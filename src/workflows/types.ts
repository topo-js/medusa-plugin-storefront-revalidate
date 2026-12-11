// Records whose change can show up on the storefront, by their Query entity name.
export type StorefrontCacheEntity =
  | "product"
  | "product_variant"
  | "product_category"
  | "product_collection"
  | "product_type"
  | "product_tag"
  | "price_list"
  | "price_set"
  | "inventory_item"
  | "inventory_level"
  | "reservation_item"
  | "region"
  | "translation";

export type StorefrontCacheReference = {
  entity: StorefrontCacheEntity;
  ids: string[];
};

export type RevalidateStorefrontWorkflowInput = {
  // Tags sent as they are, e.g. your own models' tags.
  tags?: string[];
  // Records that changed; the workflow works out the tags they affect.
  references?: StorefrontCacheReference[];
};
