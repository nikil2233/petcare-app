import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { distanceKm, formatKm } from './geo';
import { CATEGORIES, ANIMAL_CHOICES, money } from './shopText';
import ProductImage from './ProductImage';
import Cart from './Cart';
import Wishlist from './Wishlist';
import MyOrders from './MyOrders';

function ProductModal({ product, clinic, inCart, wished, onAdd, onToggleWish, goCart, onClose }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const animals = (product.animals || []).map((a) => ANIMAL_CHOICES[a] || a);
  const place = [product.clinic_address, product.clinic_city].filter(Boolean).join(', ');
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={product.name} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="secondary small modal-close" onClick={onClose}>Close</button>
        <ProductImage product={product} className="modal-img" />
        <h3>{product.name}</h3>
        <p className="product-price">{money(product.price)}</p>
        <p>
          <span className={'badge-stock' + (product.in_stock ? '' : ' out')}>
            {product.in_stock ? 'In stock' : 'Out of stock'}
          </span>{' '}
          <span className="muted">{CATEGORIES[product.category]}{animals.length ? ' for ' + animals.join(', ').toLowerCase() : ''}</span>
        </p>
        {product.description && <p>{product.description}</p>}

        <div className="shop-box">
          <strong>Sold by {product.clinic_name}</strong>
          {clinic && clinic.km != null && <p className="vet-distance">{formatKm(clinic.km)} away</p>}
          {place && <p className="muted">{place}</p>}
          <div className="vet-actions">
            {product.clinic_phone && (
              <a className="vet-phone" href={'tel:' + product.clinic_phone}>Call {product.clinic_phone}</a>
            )}
            {product.clinic_lat != null && (
              <a className="vet-phone"
                href={'https://www.google.com/maps/dir/?api=1&destination=' + product.clinic_lat + ',' + product.clinic_lng}
                target="_blank" rel="noopener noreferrer">
                Get directions
              </a>
            )}
          </div>
          <div className="vet-actions">
            {inCart ? (
              <button type="button" className="small" onClick={goCart}>In your cart. View cart</button>
            ) : (
              <button type="button" className="small" disabled={!product.in_stock} onClick={onAdd}>
                {product.in_stock ? 'Add to cart' : 'Out of stock'}
              </button>
            )}
            <button type="button" className="secondary small" aria-pressed={wished} onClick={onToggleWish}>
              {wished ? 'Saved to wishlist' : 'Save to wishlist'}
            </button>
          </div>
          <p className="muted small-note">Pay with cash when you receive or collect your order.</p>
        </div>
      </div>
    </div>
  );
}

function Browse({ user, products, loading, error, cart, wishlist, onAdd, onToggleWish, goCart }) {
  const [mode, setMode] = useState('near'); // 'near' or 'all'
  const [radius, setRadius] = useState(5);
  const [me, setMe] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState('');
  const [home, setHome] = useState(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [animal, setAnimal] = useState('any');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [clinicFilter, setClinicFilter] = useState(null);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('profiles')
      .select('home_lat, home_lng')
      .eq('id', user.id)
      .single()
      .then(({ data }) => {
        if (data && data.home_lat != null && data.home_lng != null) {
          setHome({ lat: data.home_lat, lng: data.home_lng });
        }
      });
  }, [user]);

  function locate() {
    setLocError('');
    if (!navigator.geolocation) {
      setLocError('This browser cannot share your location.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'your current location' });
        setLocating(false);
      },
      () => {
        setLocError('We could not get your location. Allow location access in the browser and try again.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  // Ask for the location once when the page opens.
  useEffect(() => {
    locate();
  }, []);

  // One entry per clinic that sells something, with its distance from the person.
  const clinicMap = new Map();
  products.forEach((p) => {
    if (!clinicMap.has(p.clinic_id)) {
      const located = p.clinic_lat != null && p.clinic_lng != null;
      clinicMap.set(p.clinic_id, {
        id: p.clinic_id,
        name: p.clinic_name,
        city: p.clinic_city,
        address: p.clinic_address,
        phone: p.clinic_phone,
        lat: p.clinic_lat,
        lng: p.clinic_lng,
        located,
        km: me && located ? distanceKm(me.lat, me.lng, p.clinic_lat, p.clinic_lng) : null,
        count: 0,
      });
    }
    clinicMap.get(p.clinic_id).count += 1;
  });
  const allClinics = [...clinicMap.values()];
  let clinics;
  if (mode === 'near') {
    clinics = allClinics.filter((c) => c.located && me && c.km <= radius).sort((a, b) => a.km - b.km);
  } else {
    clinics = [...allClinics].sort((a, b) => a.name.localeCompare(b.name));
  }
  const clinicIds = new Set(clinics.map((c) => c.id));
  const activeClinic = clinicFilter ? clinics.find((c) => c.id === clinicFilter) || null : null;

  const text = search.trim().toLowerCase();
  const shown = products
    .filter((p) => {
      if (!clinicIds.has(p.clinic_id)) return false;
      if (activeClinic && p.clinic_id !== activeClinic.id) return false;
      if (category !== 'all' && p.category !== category) return false;
      if (animal !== 'any' && !(p.animals || []).includes(animal)) return false;
      if (inStockOnly && !p.in_stock) return false;
      if (!text) return true;
      return [p.name, p.description, p.clinic_name].filter(Boolean).some((part) => part.toLowerCase().includes(text));
    })
    .sort((a, b) => (clinicMap.get(a.clinic_id).km ?? 0) - (clinicMap.get(b.clinic_id).km ?? 0) || a.name.localeCompare(b.name));
  const selectedClinic = selected ? clinicMap.get(selected.clinic_id) : null;
  const unlocated = mode === 'all' ? allClinics.filter((c) => !c.located).length : 0;

  return (
    <section className="shop-page">
      <div className="board-hero shop-hero">
        <h2>Shop</h2>
        <p>
          Pet food, medicine, toys and care products sold by the vet clinics near you. The page
          uses your location to show only the clinics close to you, Search, pick a category, or choose dog or cat, then tap a product to
          see its price and which clinic sells it.
        </p>
        <ol className="how-steps">
          <li><strong>Browse</strong><span>Clinics near you, with what they sell.</span></li>
          <li><strong>Choose</strong><span>Tap a product to see the details.</span></li>
          <li><strong>Order</strong><span>Add to your cart and check out. Pay on delivery.</span></li>
        </ol>
      </div>

      <div className="mode" role="radiogroup" aria-label="Which clinics?">
        <button type="button" role="radio" aria-checked={mode === 'near'}
          className={mode === 'near' ? 'on' : ''} onClick={() => setMode('near')}>
          Near me
        </button>
        <button type="button" role="radio" aria-checked={mode === 'all'}
          className={mode === 'all' ? 'on' : ''} onClick={() => setMode('all')}>
          All clinics
        </button>
      </div>

      {mode === 'near' && (
        <div className="near-box">
          <div>
            <strong>
              {locating ? 'Finding your location...' : me ? 'Clinics within ' + radius + ' km' : 'We need your location'}
            </strong>
            <p className="muted">
              {me
                ? 'Measured from ' + me.label + '.'
                : 'We compare it with the location each clinic has saved.'}
            </p>
          </div>
          <div className="near-actions">
            <select value={radius} onChange={(e) => setRadius(Number(e.target.value))} aria-label="Distance">
              {[1, 2, 5, 10, 20, 50, 100].map((km) => (
                <option key={km} value={km}>Within {km} km</option>
              ))}
            </select>
            <button type="button" className="small" onClick={locate} disabled={locating}>
              {me ? 'Update my location' : 'Use my location'}
            </button>
            {home && (
              <button type="button" className="secondary small"
                onClick={() => setMe({ ...home, label: 'your saved home location' })}>
                Use my home
              </button>
            )}
          </div>
        </div>
      )}
      {locError && mode === 'near' && <p className="error">{locError}</p>}

      {loading && <p>Loading products...</p>}
      {error && <p className="error">{error}</p>}

      {!loading && !error && mode === 'near' && me && clinics.length === 0 && (
        <div className="empty">
          <p>No clinic selling products within {radius} km of you. Try a bigger distance.</p>
        </div>
      )}

      {clinics.length > 0 && (
        <>
          <div className="filters">
            <input type="search" placeholder="Search products or clinics" value={search}
              onChange={(e) => setSearch(e.target.value)} aria-label="Search products" />
            <select value={animal} onChange={(e) => setAnimal(e.target.value)} aria-label="Animal">
              <option value="any">Any animal</option>
              <option value="dog">Dogs</option>
              <option value="cat">Cats</option>
              <option value="other">Other animals</option>
            </select>
            <button type="button" className={'chip' + (inStockOnly ? ' on' : '')} aria-pressed={inStockOnly}
              onClick={() => setInStockOnly(!inStockOnly)}>
              In stock only
            </button>
          </div>

          <div className="cat-row" role="group" aria-label="Category">
            {[['all', 'All'], ...Object.entries(CATEGORIES)].map(([value, label]) => (
              <button type="button" key={value} className={'chip' + (category === value ? ' on' : '')}
                aria-pressed={category === value} onClick={() => setCategory(value)}>
                {label}
              </button>
            ))}
          </div>
        </>
      )}

      {activeClinic && (
        <p className="active-shop">
          Showing products from <strong>{activeClinic.name}</strong>{' '}
          <button type="button" className="secondary small" onClick={() => setClinicFilter(null)}>Show all clinics</button>
        </p>
      )}

      {clinics.length > 0 && shown.length === 0 && (
        <div className="empty"><p>No product matches. Try another word or category.</p></div>
      )}

      <div className="product-grid">
        {shown.map((p) => {
          const c = clinicMap.get(p.clinic_id);
          return (
            <div className="product-wrap" key={p.id}>
              <button type="button" className="product-card" onClick={() => setSelected(p)}>
                <ProductImage product={p} className="product-img" />
                <span className="product-name">{p.name}</span>
                <span className="product-price">{money(p.price)}</span>
                <span className="muted">{p.clinic_name}{c.km != null ? ' · ' + formatKm(c.km) : ''}</span>
                {!p.in_stock && <span className="badge-stock out">Out of stock</span>}
              </button>
              <button type="button" className={'heart' + (wishlist.includes(p.id) ? ' on' : '')}
                aria-pressed={wishlist.includes(p.id)}
                aria-label={wishlist.includes(p.id) ? 'Remove from wishlist' : 'Save to wishlist'}
                onClick={() => onToggleWish(p.id)}>
                {wishlist.includes(p.id) ? '♥' : '♡'}
              </button>
            </div>
          );
        })}
      </div>

      {clinics.length > 0 && (
        <>
          <h3>Clinics {mode === 'near' ? 'near you' : ''}</h3>
          <div className="vet-list">
            {clinics.map((c) => (
              <article key={c.id} className={'vet-card pickable' + (c.id === clinicFilter ? ' selected' : '')}>
                <div className="vet-head"><h3>{c.name}</h3></div>
                {c.km != null && <p className="vet-distance">{formatKm(c.km)} away</p>}
                <p className="muted">{[c.address, c.city].filter(Boolean).join(', ')}</p>
                <p className="muted">{c.count} {c.count === 1 ? 'product' : 'products'}</p>
                <div className="vet-actions">
                  {c.phone && <a className="vet-phone" href={'tel:' + c.phone}>{c.phone}</a>}
                  <button type="button" className="small"
                    onClick={() => { setClinicFilter(c.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                    See its products
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      {unlocated > 0 && (
        <p className="muted">
          {unlocated} {unlocated === 1 ? 'clinic has' : 'clinics have'} not saved a location yet, so{' '}
          {unlocated === 1 ? 'it is' : 'they are'} listed, but their distance is unknown.
        </p>
      )}

      {selected && (
        <ProductModal
          product={selected}
          clinic={selectedClinic}
          inCart={cart.some((c) => c.product_id === selected.id)}
          wished={wishlist.includes(selected.id)}
          onAdd={() => onAdd(selected.id)}
          onToggleWish={() => onToggleWish(selected.id)}
          goCart={() => { setSelected(null); goCart(); }}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}

export default function ShopHome({ user }) {
  const [view, setView] = useState('browse');
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cart, setCart] = useState([]); // [{ product_id, quantity }]
  const [wishlist, setWishlist] = useState([]); // [product_id]

  useEffect(() => {
    Promise.all([
      supabase.from('public_products')
        .select('id, clinic_id, clinic_name, clinic_address, clinic_city, clinic_phone, clinic_lat, clinic_lng, name, description, category, animals, price, in_stock, photo_url')
        .order('name'),
      supabase.from('cart_items').select('product_id, quantity'),
      supabase.from('wishlist_items').select('product_id'),
    ]).then(([p, c, w]) => {
      if (p.error) setError(p.error.message);
      else {
        setProducts(p.data);
        setCart(c.data || []);
        setWishlist((w.data || []).map((row) => row.product_id));
      }
      setLoading(false);
    });
  }, []);

  async function addToCart(productId) {
    setError('');
    const existing = cart.find((c) => c.product_id === productId);
    if (existing) return;
    const { error: err } = await supabase.from('cart_items').insert({ user_id: user.id, product_id: productId });
    if (err) setError(err.message);
    else setCart((list) => [...list, { product_id: productId, quantity: 1 }]);
  }

  async function setQuantity(productId, quantity) {
    if (quantity < 1 || quantity > 20) return;
    const { error: err } = await supabase.from('cart_items').update({ quantity }).eq('user_id', user.id).eq('product_id', productId);
    if (err) setError(err.message);
    else setCart((list) => list.map((c) => (c.product_id === productId ? { ...c, quantity } : c)));
  }

  async function removeFromCart(productId) {
    const { error: err } = await supabase.from('cart_items').delete().eq('user_id', user.id).eq('product_id', productId);
    if (err) setError(err.message);
    else setCart((list) => list.filter((c) => c.product_id !== productId));
  }

  async function toggleWish(productId) {
    setError('');
    if (wishlist.includes(productId)) {
      const { error: err } = await supabase.from('wishlist_items').delete().eq('user_id', user.id).eq('product_id', productId);
      if (err) setError(err.message);
      else setWishlist((list) => list.filter((id) => id !== productId));
    } else {
      const { error: err } = await supabase.from('wishlist_items').insert({ user_id: user.id, product_id: productId });
      if (err) setError(err.message);
      else setWishlist((list) => [...list, productId]);
    }
  }

  async function afterOrder(clinicId) {
    // The cart rows for that clinic were removed by the server.
    const ids = new Set(products.filter((p) => p.clinic_id === clinicId).map((p) => p.id));
    setCart((list) => list.filter((c) => !ids.has(c.product_id)));
    setView('orders');
  }

  const cartCount = cart.reduce((sum, c) => sum + c.quantity, 0);
  const tabs = [
    ['browse', 'Browse'],
    ['wishlist', 'Wishlist' + (wishlist.length ? ' (' + wishlist.length + ')' : '')],
    ['cart', 'Cart' + (cartCount ? ' (' + cartCount + ')' : '')],
    ['orders', 'My orders'],
  ];

  return (
    <>
      <div className="tabs" role="tablist" aria-label="Shop sections">
        {tabs.map(([id, label]) => (
          <button type="button" key={id} role="tab" aria-selected={view === id}
            className={view === id ? 'active' : ''} onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </div>
      {view !== 'browse' && error && <p className="error">{error}</p>}
      {view === 'browse' && (
        <Browse user={user} products={products} loading={loading} error={error} cart={cart} wishlist={wishlist}
          onAdd={addToCart} onToggleWish={toggleWish} goCart={() => setView('cart')} />
      )}
      {view === 'wishlist' && (
        <Wishlist products={products} wishlist={wishlist} cart={cart} onAdd={addToCart}
          onRemove={toggleWish} goCart={() => setView('cart')} goBrowse={() => setView('browse')} />
      )}
      {view === 'cart' && (
        <Cart user={user} products={products} cart={cart} setQuantity={setQuantity}
          onRemove={removeFromCart} onOrdered={afterOrder} goBrowse={() => setView('browse')} />
      )}
      {view === 'orders' && <MyOrders goBrowse={() => setView('browse')} />}
    </>
  );
}
