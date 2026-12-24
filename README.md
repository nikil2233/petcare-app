# PetCare

A free pet-care platform for Sri Lanka. Owners find vets and shelters near them, book appointments,
request boarding, shop clinic products and send emergency alerts (guests can report a stray animal
without an account). Vets, shelters and admins have their own screens.

Built as a DevOps portfolio project: a React frontend, a Supabase backend (Postgres, Auth, Storage)
with Row Level Security, automated CI, Docker and a free deployment.

**Live demo:** set up by the deploy workflow (see [Deploy](#deploy)).

## Features

| Role | What they can do |
|---|---|
| Guest | Send an emergency alert for a stray animal (no sign-up). |
| Owner | Pets and profile, find vets and shelters on a map (nearest first), book appointments, favourite vet, boarding requests, shop with wishlist, cart and orders, own-pet emergencies, notifications, chat. |
| Vet clinic | Emergency inbox with sound, appointments, products and orders, clinic profile with location and opening hours, hand a stray over to a shelter. |
| Shelter | Boarding requests, stray handovers, shelter profile with photos and price. |
| Admin | Approve or suspend vets and shelters, platform statistics. |

## Tech and why

- **React 19 + Vite**: fast builds, plain static output that any host can serve.
- **Supabase**: Postgres, login, file storage and an auto API, free tier.
- **Row Level Security (RLS)**: the database itself decides who can see which row. The browser only holds a public key.
- **Leaflet + OpenStreetMap**: maps with no API key and no cost.
- **GitHub Actions, Docker, GitHub Pages**: free CI/CD.

## Security design (short)

- Every table has RLS on; a database test fails the build if one does not (`supabase/tests/rls.test.sql`).
- Writes go through `security definer` functions (RPCs) that validate input, check the caller's role and rate-limit. Tables are read-only to the browser.
- Roles cannot be changed by users; vets and shelters must be approved by an admin first.
- Private details (pet health, phone numbers) are only visible to the owner and the one business they dealt with.
- Public pages use views that expose only safe columns of approved businesses.
- Chat is only allowed between people who already have a booking, order or boarding request together.
- No secrets in git: `.env` files are ignored; the anon key is public by design.

## Project layout

```
frontend/            React app (Dockerfile, nginx.conf)
supabase/migrations/ every database change, in order (the database can be rebuilt from these)
supabase/tests/      pgTAP security tests
.github/workflows/   ci.yml (lint, build, database, docker) and deploy.yml (GitHub Pages)
docs/diagrams.md     ERD, use cases, sequence diagrams, pipeline
docker-compose.yml   run the app in a container
```

## Run it locally

1. Create a free project at [supabase.com](https://supabase.com).
2. In the SQL Editor, run each file in `supabase/migrations/` in filename order.
3. In `frontend/`, create `.env.local` (see `.env.example`):
   ```
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-key
   ```
4. Start the app:
   ```
   cd frontend
   npm install
   npm run dev
   ```
5. In Supabase, Authentication > Sign In / Providers: turn on **Allow anonymous sign-ins** (needed for guest emergency alerts).
6. To make an admin: sign up, then in the SQL Editor run
   `update public.profiles set role = 'admin', approval_status = 'approved' where id = (select id from auth.users where email = 'you@example.com');`

## Run with Docker

```
cp .env.example .env      # then fill in your values
docker compose up --build
```

Open http://localhost:8080. The image is built in two stages (Node builds, nginx serves) and is a few tens of MB.

## CI/CD

`.github/workflows/ci.yml` runs on every push and pull request:

1. **Frontend**: `npm ci`, lint, build.
2. **Database**: starts a fresh local Supabase, applies every migration in order, then runs the pgTAP security tests.
3. **Docker**: builds the image to prove the Dockerfile works.

Dependabot opens weekly pull requests for npm, Actions and Docker updates.

## Deploy

`.github/workflows/deploy.yml` publishes the app to GitHub Pages on every push to `main`.
One-time setup:

1. Repository Settings > Pages > Source: **GitHub Actions**.
2. Settings > Secrets and variables > Actions: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Supabase > Authentication > URL Configuration: set the Site URL to your Pages address.

Before real users: turn email confirmation back on (Authentication > Sign In / Providers > Email) and enable CAPTCHA (Authentication > Attack Protection) so guest alerts cannot be spammed.

## Diagrams

See [docs/diagrams.md](docs/diagrams.md).

## Decisions worth explaining in an interview

- **Why RLS plus RPCs?** The frontend is public code, so the database must enforce the rules. RPCs keep multi-step actions (placing an order, accepting boarding) atomic and validated.
- **Why polling, not realtime?** Simpler and free-tier friendly; the screens poll every 5 to 15 seconds. Realtime is a possible upgrade.
- **Why cash on delivery?** No payment gateway is needed in Sri Lanka for a portfolio project; the order flow is the same.
- **An RLS gotcha I hit:** a policy that counts rows of its own table causes "infinite recursion detected in policy". Limits are enforced with triggers instead.
