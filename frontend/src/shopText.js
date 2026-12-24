export const CATEGORIES = {
  food: 'Food',
  medicine: 'Medicine',
  toys: 'Toys',
  accessories: 'Accessories',
  grooming: 'Grooming',
  other: 'Other',
};

export const ANIMAL_CHOICES = { dog: 'Dogs', cat: 'Cats', other: 'Other animals' };

export function money(value) {
  return 'Rs. ' + Number(value).toLocaleString('en-US');
}

// Path of a photo inside the product-photos bucket, or null for photos kept elsewhere.
export function productPhotoPath(url) {
  if (!url) return null;
  const marker = '/product-photos/';
  const at = url.indexOf(marker);
  return at === -1 ? null : decodeURIComponent(url.slice(at + marker.length));
}

export const DECLINE_REASONS = {
  out_of_stock: 'Some products are out of stock',
  cannot_deliver: 'We cannot deliver to that address',
  other: 'Other reason',
};

// What the status means for the person reading it.
export function statusLabel(order, forClinic) {
  switch (order.status) {
    case 'placed': return forClinic ? 'New order' : 'Waiting for the clinic';
    case 'accepted': return 'Accepted, being prepared';
    case 'ready': return order.fulfilment === 'delivery' ? 'On the way' : 'Ready to collect';
    case 'completed': return 'Completed';
    default: return order.cancelled_by === 'owner' ? 'Cancelled by customer' : 'Declined by the clinic';
  }
}

export function formatWhen(iso) {
  return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
