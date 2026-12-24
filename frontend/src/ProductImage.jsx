import { useState } from 'react';

export default function ProductImage({ product, className }) {
  const [broken, setBroken] = useState(false);
  if (!product.photo_url || broken) {
    return <div className={'product-noimg ' + (className || '')}>{product.name.slice(0, 1).toUpperCase()}</div>;
  }
  return <img className={className} src={product.photo_url} alt={product.name} onError={() => setBroken(true)} />;
}
