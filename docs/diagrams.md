# PetCare diagrams

All diagrams are [Mermaid](https://mermaid.js.org/) and render directly on GitHub.

## 1. Database (ERD)

Only the important columns are shown. `auth.users` is Supabase's own login table.

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "same id"
    PROFILES ||--o{ PETS : owns
    PROFILES ||--o| CLINICS : "vet runs"
    PROFILES ||--o| SHELTERS : "shelter runs"
    PROFILES }o--o| CLINICS : "favourite vet"
    CLINICS ||--o{ PRODUCTS : sells
    PROFILES ||--o{ WISHLIST_ITEMS : saves
    PROFILES ||--o{ CART_ITEMS : adds
    PRODUCTS ||--o{ WISHLIST_ITEMS : in
    PRODUCTS ||--o{ CART_ITEMS : in
    PROFILES ||--o{ ORDERS : places
    CLINICS ||--o{ ORDERS : receives
    ORDERS ||--|{ ORDER_ITEMS : contains
    PROFILES ||--o{ APPOINTMENTS : books
    CLINICS ||--o{ APPOINTMENTS : receives
    PETS ||--o{ APPOINTMENTS : "is for"
    PROFILES ||--o{ BOARDING_REQUESTS : asks
    SHELTERS ||--o{ BOARDING_REQUESTS : receives
    PETS ||--o{ BOARDING_REQUESTS : "is for"
    AUTH_USERS ||--o{ EMERGENCY_REQUESTS : "reports (owner or guest)"
    CLINICS ||--o{ EMERGENCY_REQUESTS : receives
    EMERGENCY_REQUESTS ||--o{ STRAY_HANDOFFS : "may lead to"
    CLINICS ||--o{ STRAY_HANDOFFS : sends
    SHELTERS ||--o{ STRAY_HANDOFFS : receives
    PROFILES ||--o{ NOTIFICATIONS : gets
    PROFILES ||--o{ MESSAGES : "sends / receives"

    PROFILES {
        uuid id PK
        text role "owner, vet, shelter, staff, admin"
        text approval_status "pending, approved, rejected"
        text full_name
        bigint favorite_clinic_id FK
    }
    PETS {
        bigint id PK
        uuid owner_id FK
        text name
        text species
        text allergies
    }
    CLINICS {
        bigint id PK
        uuid owner_id FK
        float lat
        float lng
        jsonb opening_hours
        bool accepts_emergency
        bool treats_strays
    }
    SHELTERS {
        bigint id PK
        uuid owner_id FK
        int capacity
        int price_per_day
        text_array animals
        text_array photos
    }
    PRODUCTS {
        bigint id PK
        bigint clinic_id FK
        text category
        int price
        bool in_stock
    }
    ORDERS {
        bigint id PK
        uuid owner_id FK
        bigint clinic_id FK
        text status "placed, accepted, ready, completed, cancelled"
        text fulfilment "delivery or pickup"
        int total
    }
    APPOINTMENTS {
        bigint id PK
        uuid owner_id FK
        bigint clinic_id FK
        text status "requested, confirmed, declined, cancelled, completed"
        timestamptz scheduled_at
    }
    BOARDING_REQUESTS {
        bigint id PK
        uuid owner_id FK
        bigint shelter_id FK
        date start_date
        date end_date
        text status "requested, accepted, declined, cancelled, completed"
    }
    EMERGENCY_REQUESTS {
        uuid id PK
        uuid reporter_id FK
        bigint clinic_id FK
        text kind "stray or own_pet"
        text status "sent, accepted, declined, cancelled, no_response"
    }
    STRAY_HANDOFFS {
        bigint id PK
        uuid emergency_id FK
        bigint clinic_id FK
        bigint shelter_id FK
        text status "requested, accepted, declined, cancelled, completed"
    }
```

## 2. Use cases (who can do what)

```mermaid
flowchart LR
    guest([Guest])
    owner([Pet owner])
    vet([Vet clinic])
    shelter([Shelter])
    admin([Admin])

    guest --> g1[Send an emergency alert for a stray animal]

    owner --> o1[Manage pets and profile]
    owner --> o2[Find vets and shelters on a map]
    owner --> o3[Book a vet appointment / set a favourite vet]
    owner --> o4[Request boarding at a shelter]
    owner --> o5[Shop clinic products: wishlist, cart, order]
    owner --> o6[Send an emergency alert for their own pet]
    owner --> o7[Chat with a clinic or shelter they dealt with]

    vet --> v1[Accept or decline emergency alerts]
    vet --> v2[Confirm or decline appointments]
    vet --> v3[Manage products and orders]
    vet --> v4[Edit clinic profile, location and opening hours]
    vet --> v5[Hand over a stray to a shelter]

    shelter --> s1[Accept or decline boarding requests]
    shelter --> s2[Edit shelter profile, price, photos]
    shelter --> s3[Accept or decline stray handovers]

    admin --> a1[Approve or suspend vets and shelters]
    admin --> a2[See platform statistics]

    vet -. needs .-> a1
    shelter -. needs .-> a1
```

## 3. Sequence: emergency alert for a stray (guest)

```mermaid
sequenceDiagram
    actor Guest
    participant App as React app
    participant DB as Supabase (Postgres + RLS)
    actor Vet as Vet clinic

    Guest->>App: Tap "Emergency", allow location
    App->>DB: signInAnonymously()
    DB-->>App: temporary guest session
    App->>DB: rpc send_emergency(clinic, stray, animal, problems, phone, lat, lng)
    DB->>DB: checks: nearby approved clinic, rate limit, guest cannot report "own pet"
    DB-->>App: alert id
    loop every few seconds
        Vet->>DB: rpc vet_emergency_inbox()
        DB-->>Vet: new alert (sound plays)
    end
    Vet->>DB: rpc respond_emergency(id, accept)
    App->>DB: poll alert status
    DB-->>App: accepted, ETA
    App-->>Guest: "The clinic is preparing"
```

## 4. Sequence: shop order

```mermaid
sequenceDiagram
    actor Owner
    participant App as React app
    participant DB as Supabase
    actor Clinic as Vet clinic

    Owner->>App: Add products to cart
    App->>DB: insert cart_items (RLS: own rows, max 50)
    Owner->>App: Checkout (delivery or pickup, cash on delivery)
    App->>DB: rpc place_order()
    DB->>DB: one order per clinic, prices copied, cart cleared
    DB-->>Clinic: notification "New order"
    Clinic->>DB: rpc update_order_status(accepted)
    DB-->>Owner: notification "Order accepted"
    Clinic->>DB: rpc update_order_status(ready, then completed)
    DB-->>Owner: notification at each step
```

## 5. Sequence: boarding request

```mermaid
sequenceDiagram
    actor Owner
    participant DB as Supabase
    actor Shelter

    Owner->>DB: rpc request_boarding(shelter, pet, dates, phone)
    DB->>DB: checks: dates, species accepted, no overlap for this pet, rate limit
    DB-->>Shelter: notification "New boarding request"
    Shelter->>DB: rpc respond_boarding(accept)
    DB->>DB: refuses if the shelter is already full on those dates
    DB-->>Owner: notification "Boarding accepted"
    Note over Owner,Shelter: Both can now chat (chat_partners)
    Shelter->>DB: rpc respond_boarding(complete) after the stay
```

## 6. Architecture and delivery pipeline

```mermaid
flowchart LR
    dev[Developer] -->|git push| gh[GitHub]
    gh --> ci{{GitHub Actions CI}}
    ci --> l[Lint + build frontend]
    ci --> m[Fresh Supabase: apply all migrations + security tests]
    ci --> d[Build Docker image]
    gh -->|main branch| cd{{Deploy workflow}}
    cd --> pages[GitHub Pages: static React app]
    pages -->|HTTPS + anon key| sb[(Supabase: Auth, Postgres with RLS, Storage)]
```
