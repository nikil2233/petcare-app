import { money } from './shopText';
import ProductImage from './ProductImage';

export default function Wishlist({ products, wishlist, cart, onAdd, onRemove, goCart, goBrowse }) {
  const saved = products.filter((p) => wishlist.includes(p.id));
  return (
    <section>
      <h2>Wishlist</h2>
      <p className="muted">Products you saved for later.</p>
      {saved.length === 0 && (
        <div className="empty">
          <p>Your wishlist is empty. Tap the heart on a product to save it here.</p>
          <button type="button" className="small" onClick={goBrowse}>Browse products</button>
        </div>
      )}
      <div className="product-grid">
        {saved.map((p) => {
          const inCart = cart.some((c) => c.product_id === p.id);
          return (
            <article key={p.id} className="product-card static">
              <ProductImage product={p} className="product-img" />
              <span className="product-name">{p.name}</span>
              <span className="product-price">{money(p.price)}</span>
              <span className="muted">{p.clinic_name}{p.clinic_city ? ', ' + p.clinic_city : ''}</span>
              {!p.in_stock && <span className="badge-stock out">Out of stock</span>}
              <div className="card-buttons">
                {inCart ? (
                  <button type="button" className="small" onClick={goCart}>View cart</button>
                ) : (
                  <button type="button" className="small" disabled={!p.in_stock} onClick={() => onAdd(p.id)}>
                    Add to cart
                  </button>
                )}
                <button type="button" className="secondary small" onClick={() => onRemove(p.id)}>Remove</button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
