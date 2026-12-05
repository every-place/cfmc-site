// Typed access to src/data/products.json (the Store's list of downloads).
import data from './products.json';
export type Product = (typeof data)[number];
export const products: Product[] = data;
export const getProduct = (slug: string) => products.find((p) => p.slug === slug);
