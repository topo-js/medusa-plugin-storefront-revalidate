import { changedProductTags, STOREFRONT_CACHE_TAGS, unique } from "../../utils";
import type {
  RevalidateStorefrontWorkflowInput,
  StorefrontCacheEntity,
} from "../types";

type ProductRef = { product_id?: string | null } | null;

// The fields read from Query rows; each query selects only some of them.
type Row = {
  id?: string | null;
  handle?: string | null;
  product_id?: string | null;
  price_set_id?: string | null;
  inventory_item_id?: string | null;
  reference?: string | null;
  reference_id?: string | null;
  variant?: ProductRef;
  variants?: ProductRef[] | null;
};

type Rows = Row[];

// The slice of Query used here, so unit tests can pass a plain object.
export type CacheTagsQuery = {
  graph: (args: Record<string, unknown>) => Promise<{ data: Rows }>;
};

const PAGE = 500;

// Past this many products, one `products` tag replaces their individual tags:
// fewer requests, and a mass change (a price list, a sync) refreshes everything.
export const MAX_PRODUCTS_PER_REVALIDATION = 100;

const chunks = (ids: string[]): string[][] => {
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += PAGE) {
    out.push(ids.slice(i, i + PAGE));
  }

  return out;
};

// Rows of `entity` with these ids, PAGE ids per query. withDeleted: a deleted
// record's page must be refreshed too, to stop showing it.
async function rowsOf(
  query: CacheTagsQuery,
  entity: string,
  fields: string[],
  ids: string[],
): Promise<Rows> {
  const rows: Rows = [];
  for (const chunk of chunks(unique(ids))) {
    const { data } = await query.graph({
      entity,
      fields,
      filters: { id: chunk },
      withDeleted: true,
    });

    rows.push(...data);
  }

  return rows;
}

const strings = (values: unknown[]): string[] =>
  values.filter((value): value is string => typeof value === "string");

async function productIdsOfInventoryItems(
  query: CacheTagsQuery,
  ids: string[],
): Promise<string[]> {
  const items = await rowsOf(
    query,
    "inventory_item",
    ["id", "variants.product_id"],
    ids,
  );

  return strings(
    items.flatMap((item) =>
      (item.variants ?? []).map((variant) => variant?.product_id),
    ),
  );
}

async function productIdsOfPriceSets(
  query: CacheTagsQuery,
  ids: string[],
): Promise<string[]> {
  const priceSets = await rowsOf(
    query,
    "price_set",
    ["id", "variant.product_id"],
    ids,
  );

  return strings(priceSets.map((priceSet) => priceSet.variant?.product_id));
}

// Prices are not filtered by id but by list, so they are read page by page.
async function priceSetIdsOfPriceLists(
  query: CacheTagsQuery,
  ids: string[],
): Promise<string[]> {
  const priceSetIds: string[] = [];
  for (const chunk of chunks(unique(ids))) {
    for (let skip = 0; ; skip += PAGE) {
      const { data } = await query.graph({
        entity: "price",
        fields: ["id", "price_set_id"],
        filters: { price_list_id: chunk },
        pagination: { skip, take: PAGE },
      });

      priceSetIds.push(...strings(data.map((price) => price.price_set_id)));
      if (data.length < PAGE) {
        break;
      }
    }
  }

  return priceSetIds;
}

type Resolved = { tags: string[]; productIds: string[] };

// Translations point at the record they translate (`reference`, `reference_id`).
const TRANSLATED_ENTITIES: Partial<Record<string, StorefrontCacheEntity>> = {
  product: "product",
  product_variant: "product_variant",
  product_category: "product_category",
  product_collection: "product_collection",
  product_type: "product_type",
  product_tag: "product_tag",
};

async function resolve(
  query: CacheTagsQuery,
  entity: StorefrontCacheEntity,
  ids: string[],
): Promise<Resolved> {
  switch (entity) {
    case "product":
      return { tags: [], productIds: ids };
    case "product_variant": {
      const variants = await rowsOf(
        query,
        "product_variant",
        ["id", "product_id"],
        ids,
      );

      return {
        tags: [],
        productIds: strings(variants.map((v) => v.product_id)),
      };
    }
    case "product_category":
      return {
        tags: [
          STOREFRONT_CACHE_TAGS.categories,
          STOREFRONT_CACHE_TAGS.productList,
        ],
        productIds: [],
      };
    case "product_collection":
      return {
        tags: [
          STOREFRONT_CACHE_TAGS.collections,
          STOREFRONT_CACHE_TAGS.productList,
        ],
        productIds: [],
      };
    case "product_type":
    case "product_tag":
      // Shown on product pages and used as listing filters; rare changes, so
      // every product rather than looking up the products that carry them.
      return { tags: [STOREFRONT_CACHE_TAGS.products], productIds: [] };
    case "region":
      // Prices and currencies are per region.
      return {
        tags: [STOREFRONT_CACHE_TAGS.regions, STOREFRONT_CACHE_TAGS.products],
        productIds: [],
      };
    case "price_set":
      return { tags: [], productIds: await productIdsOfPriceSets(query, ids) };
    case "price_list":
      return {
        tags: [],
        productIds: await productIdsOfPriceSets(
          query,
          await priceSetIdsOfPriceLists(query, ids),
        ),
      };
    case "inventory_item":
      return {
        tags: [],
        productIds: await productIdsOfInventoryItems(query, ids),
      };
    case "inventory_level":
    case "reservation_item": {
      const rows = await rowsOf(
        query,
        entity,
        ["id", "inventory_item_id"],
        ids,
      );

      return {
        tags: [],
        productIds: await productIdsOfInventoryItems(
          query,
          strings(rows.map((row) => row.inventory_item_id)),
        ),
      };
    }
    case "translation": {
      const translations = await rowsOf(
        query,
        "translation",
        ["id", "reference", "reference_id"],
        ids,
      );

      const resolved: Resolved = { tags: [], productIds: [] };
      for (const translation of translations) {
        const translated =
          translation.reference && TRANSLATED_ENTITIES[translation.reference];

        if (translated && translation.reference_id) {
          const { tags, productIds } = await resolve(query, translated, [
            translation.reference_id,
          ]);

          resolved.tags.push(...tags);
          resolved.productIds.push(...productIds);
        }
      }

      return resolved;
    }
    default:
      return { tags: [], productIds: [] };
  }
}

// The storefront cache tags that the given tags and changed records affect.
// No input, no tags: Medusa reruns a queued retry without it when the workflow's
// stored execution is gone (e.g. the database was restored but not Redis).
export async function getCacheTags(
  query: CacheTagsQuery,
  { tags = [], references = [] }: RevalidateStorefrontWorkflowInput = {},
): Promise<string[]> {
  const all = [...tags];
  const productIds: string[] = [];

  for (const { entity, ids } of references) {
    const resolved = await resolve(query, entity, unique(ids ?? []));
    all.push(...resolved.tags);
    productIds.push(...resolved.productIds);
  }

  const changed = unique(productIds);
  if (changed.length > MAX_PRODUCTS_PER_REVALIDATION) {
    all.push(STOREFRONT_CACHE_TAGS.products);
  } else if (changed.length) {
    const products = await rowsOf(query, "product", ["id", "handle"], changed);

    all.push(...changedProductTags(products));
  }

  return unique(all);
}
