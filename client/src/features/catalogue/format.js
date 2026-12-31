const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

// Prices arrive as text ("499.00") and are formatted without becoming a number first.
export const formatPrice = (price) => rupees.format(price);

export function formatPriceRange({ minPrice, maxPrice }) {
  if (minPrice === null) return '–';
  return minPrice === maxPrice ? formatPrice(minPrice) : `${formatPrice(minPrice)} – ${formatPrice(maxPrice)}`;
}
