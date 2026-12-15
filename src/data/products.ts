// Typed access to src/data/products.json (the Store's list of downloads).
// A product with "retired": true is no longer sold or shown, but past buyers can still download it
// (the thank-you page and the Worker read every product).
import data from './products.json';
export type Product = (typeof data)[number] & { retired?: boolean };
export const allProducts: Product[] = data;
export const products: Product[] = allProducts.filter((p) => !p.retired);
export const getProduct = (slug: string) => allProducts.find((p) => p.slug === slug);
