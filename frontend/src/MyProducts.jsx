import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { CATEGORIES, ANIMAL_CHOICES, money, productPhotoPath } from './shopText';

const EMPTY = { name: '', description: '', category: 'food', animals: ['dog', 'cat'], price: '', in_stock: true, photo_url: '' };

function toggle(list, value) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export default function MyProducts({ user }) {
  const [clinicId, setClinicId] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState(null); // null, or { id|null, ...fields }
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmId, setConfirmId] = useState(null);

  async function load() {
    const shop = await supabase.from('clinics').select('id').eq('owner_id', user.id).single();
    if (shop.error) {
      setMessage(shop.error.message);
      setLoading(false);
      return;
    }
    setClinicId(shop.data.id);
    const list = await supabase.from('products')
      .select('id, name, description, category, animals, price, in_stock, photo_url')
      .eq('clinic_id', shop.data.id)
      .order('created_at', { ascending: false });
    if (list.error) setMessage(list.error.message);
    else setProducts(list.data);
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  async function removeStoredPhoto(url) {
    const path = productPhotoPath(url);
    if (path) await supabase.storage.from('product-photos').remove([path]);
  }

  async function uploadPhoto(event) {
    const file = (event.target.files || [])[0];
    event.target.value = '';
    if (!file) return;
    setMessage('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setMessage('Only JPG, PNG or WebP photos are allowed.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setMessage('The photo must be smaller than 2 MB.');
      return;
    }
    setUploading(true);
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = user.id + '/' + crypto.randomUUID() + '.' + ext;
    const { error } = await supabase.storage.from('product-photos').upload(path, file);
    if (error) setMessage(error.message);
    else {
      const url = supabase.storage.from('product-photos').getPublicUrl(path).data.publicUrl;
      setEditing((e) => ({ ...e, photo_url: url, newPhoto: url }));
    }
    setUploading(false);
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    const fields = {
      name: editing.name.trim(),
      description: editing.description.trim() === '' ? null : editing.description.trim(),
      category: editing.category,
      animals: editing.animals,
      price: Number(editing.price),
      in_stock: editing.in_stock,
      photo_url: editing.photo_url || null,
    };
    const result = editing.id
      ? await supabase.from('products').update(fields).eq('id', editing.id)
      : await supabase.from('products').insert({ ...fields, clinic_id: clinicId });
    if (result.error) {
      setMessage(result.error.message);
    } else {
      if (editing.id && editing.oldPhoto && editing.oldPhoto !== editing.photo_url) await removeStoredPhoto(editing.oldPhoto);
      setEditing(null);
      await load();
    }
    setSaving(false);
  }

  async function cancelEdit() {
    // A photo uploaded during this edit but never saved is thrown away.
    if (editing && editing.newPhoto) await removeStoredPhoto(editing.newPhoto);
    setEditing(null);
    setMessage('');
  }

  async function setStock(product, inStock) {
    const { error } = await supabase.from('products').update({ in_stock: inStock }).eq('id', product.id);
    if (error) setMessage(error.message);
    else setProducts((list) => list.map((p) => (p.id === product.id ? { ...p, in_stock: inStock } : p)));
  }

  async function remove(product) {
    const { error } = await supabase.from('products').delete().eq('id', product.id);
    if (error) setMessage(error.message);
    else {
      await removeStoredPhoto(product.photo_url);
      setProducts((list) => list.filter((p) => p.id !== product.id));
    }
    setConfirmId(null);
  }

  if (loading) return <p>Loading products...</p>;

  if (editing) {
    return (
      <form onSubmit={save}>
        <h2>{editing.id ? 'Edit product' : 'Add a product'}</h2>
        <input placeholder="Product name" value={editing.name} maxLength={100} required
          onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
        <textarea rows={3} placeholder="Describe it: brand, size, what it is good for" maxLength={1000}
          value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
        <div className="two-fields">
          <label>
            <span className="muted">Category</span>
            <select value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })}>
              {Object.entries(CATEGORIES).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
          </label>
          <label>
            <span className="muted">Price (Rs.)</span>
            <input type="number" min="0" max="10000000" required value={editing.price}
              onChange={(e) => setEditing({ ...editing, price: e.target.value })} />
          </label>
        </div>
        <fieldset className="check-group">
          <legend>Who is it for?</legend>
          {Object.entries(ANIMAL_CHOICES).map(([value, label]) => (
            <label className="check" key={value}>
              <input type="checkbox" checked={editing.animals.includes(value)}
                onChange={() => setEditing({ ...editing, animals: toggle(editing.animals, value) })} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <label className="check">
          <input type="checkbox" checked={editing.in_stock}
            onChange={(e) => setEditing({ ...editing, in_stock: e.target.checked })} />
          <span>In stock</span>
        </label>

        <div className="photo-grid">
          {editing.photo_url && (
            <div className="photo-tile">
              <img src={editing.photo_url} alt="Product" />
              <button type="button" className="secondary small"
                onClick={() => setEditing({ ...editing, photo_url: '' })}>Remove photo</button>
            </div>
          )}
        </div>
        <label className="upload-btn">
          {uploading ? 'Uploading...' : editing.photo_url ? 'Change photo' : 'Add a photo'}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadPhoto} disabled={uploading} />
        </label>
        <p className="muted">JPG, PNG or WebP, up to 2 MB.</p>

        <div className="form-row">
          <button type="submit" disabled={saving || uploading || editing.animals.length === 0}>
            {saving ? 'Saving...' : 'Save product'}
          </button>
          <button type="button" className="secondary" onClick={cancelEdit}>Cancel</button>
        </div>
        {editing.animals.length === 0 && <p className="muted">Pick at least one animal.</p>}
        {message && <p className="error">{message}</p>}
      </form>
    );
  }

  return (
    <div>
      <div className="head-row">
        <h2>My products</h2>
        <button type="button" onClick={() => setEditing({ ...EMPTY, id: null })}>Add a product</button>
      </div>
      {message && <p className="error">{message}</p>}
      {products.length === 0 && (
        <div className="empty"><p>You have not added any products yet. Add your first one so owners can find it.</p></div>
      )}
      <div className="my-products">
        {products.map((p) => (
          <article key={p.id} className="my-product">
            {p.photo_url ? <img src={p.photo_url} alt="" /> : <div className="product-noimg">{p.name.slice(0, 1).toUpperCase()}</div>}
            <div className="my-product-info">
              <strong>{p.name}</strong>
              <span>{money(p.price)} · {CATEGORIES[p.category]}</span>
              <span className={'badge-stock' + (p.in_stock ? '' : ' out')}>{p.in_stock ? 'In stock' : 'Out of stock'}</span>
            </div>
            <div className="my-product-actions">
              <button type="button" className="secondary small" onClick={() => setStock(p, !p.in_stock)}>
                {p.in_stock ? 'Mark out of stock' : 'Mark in stock'}
              </button>
              <button type="button" className="secondary small"
                onClick={() => setEditing({ ...p, description: p.description ?? '', price: String(p.price), photo_url: p.photo_url ?? '', oldPhoto: p.photo_url })}>
                Edit
              </button>
              {confirmId === p.id ? (
                <>
                  <button type="button" className="danger small" onClick={() => remove(p)}>Yes, delete</button>
                  <button type="button" className="secondary small" onClick={() => setConfirmId(null)}>Keep</button>
                </>
              ) : (
                <button type="button" className="secondary small" onClick={() => setConfirmId(p.id)}>Delete</button>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
