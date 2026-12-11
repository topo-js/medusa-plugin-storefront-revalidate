// Cache tags shared by the backend (what it revalidates) and the storefront (what
// its fetches carry). No Medusa imports: the storefront entry re-exports this.

export const STOREFRONT_CACHE_TAGS = {
  // Every product fetch: product pages and listings. Revalidated when too many
  // products change at once to name them one by one.
  products: "products",
  // Product listings only: home grids, category and collection pages, search.
  productList: "product-list",
  categories: "categories",
  collections: "collections",
  regions: "regions",
} as const;

// The most tags one webhook request carries; the route handler accepts this many.
export const MAX_TAGS_PER_REQUEST = 50;

export const productTag = (idOrHandle: string): string =>
  `product-${idOrHandle}`;

export type ProductCacheKey = { id?: string | null; handle?: string | null };

const productKeys = ({ id, handle }: ProductCacheKey): string[] =>
  [id, handle].filter((key): key is string => !!key).map(productTag);

// The tags to put on each kind of storefront fetch, e.g.
// `next: { tags: cacheTags.product({ handle }) }`.
export const cacheTags = {
  // One product page, by id, handle or both.
  product: (product: ProductCacheKey): string[] => [
    STOREFRONT_CACHE_TAGS.products,
    ...productKeys(product),
  ],
  // Any list of products.
  productList: (): string[] => [
    STOREFRONT_CACHE_TAGS.products,
    STOREFRONT_CACHE_TAGS.productList,
  ],
  categories: (): string[] => [STOREFRONT_CACHE_TAGS.categories],
  collections: (): string[] => [STOREFRONT_CACHE_TAGS.collections],
  regions: (): string[] => [STOREFRONT_CACHE_TAGS.regions],
};

// What the backend revalidates when products change: their pages and every listing.
export const changedProductTags = (products: ProductCacheKey[]): string[] =>
  unique([STOREFRONT_CACHE_TAGS.productList, ...products.flatMap(productKeys)]);

export const unique = (tags: string[]): string[] => [
  ...new Set(tags.filter(Boolean)),
];
