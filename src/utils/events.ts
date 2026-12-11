import type {
  RevalidateStorefrontWorkflowInput,
  StorefrontCacheEntity,
} from "../workflows/types";
import { STOREFRONT_CACHE_TAGS } from "./cache-tags";

const ACTIONS = ["created", "updated", "deleted"];

// Event prefix (before the dot) → the record its `id` points to.
const ENTITY_EVENTS: Record<string, StorefrontCacheEntity> = {
  product: "product",
  "product-variant": "product_variant",
  "product-category": "product_category",
  "product-collection": "product_collection",
  "product-type": "product_type",
  "product-tag": "product_tag",
  region: "region",
  "price-list": "price_list",
  "inventory-item": "inventory_item",
  "inventory-level": "inventory_level",
  "reservation-item": "reservation_item",
  translation: "translation",
};

const PRICE_LIST_PRICE_EVENTS = [
  "price-list.prices_added",
  "price-list.prices_updated",
  "price-list.prices_removed",
];

// Every event the plugin's subscriber listens to.
export const REVALIDATE_EVENTS: string[] = [
  ...Object.keys(ENTITY_EVENTS).flatMap((prefix) =>
    ACTIONS.map((action) => `${prefix}.${action}`),
  ),
  ...PRICE_LIST_PRICE_EVENTS,
];

type EventPayload = { id?: string | string[]; price_set_ids?: string[] };

// Core events carry one payload ({ id }); some emitters send a list of them or
// a list of ids ({ id: [...] }).
const payloadsOf = (data: unknown): EventPayload[] =>
  ([] as unknown[])
    .concat(data)
    .filter(
      (payload): payload is EventPayload =>
        !!payload && typeof payload === "object",
    );

const idsOf = (payloads: EventPayload[]): string[] =>
  payloads
    .flatMap((payload) => ([] as unknown[]).concat(payload.id))
    .filter((id): id is string => typeof id === "string" && !!id);

// The revalidateStorefrontWorkflow input for an event, or null to ignore it.
export function revalidateInputForEvent(
  name: string,
  data: unknown,
): RevalidateStorefrontWorkflowInput | null {
  const payloads = payloadsOf(data);

  if (PRICE_LIST_PRICE_EVENTS.includes(name)) {
    const ids = payloads.flatMap((payload) => payload.price_set_ids ?? []);
    return ids.length ? { references: [{ entity: "price_set", ids }] } : null;
  }

  // A deleted list takes its prices with it, so its products can't be found.
  if (name === "price-list.deleted") {
    return { tags: [STOREFRONT_CACHE_TAGS.products] };
  }

  const entity = ENTITY_EVENTS[name.split(".")[0]];
  const ids = idsOf(payloads);
  if (!entity || !ids.length) {
    return null;
  }

  return { references: [{ entity, ids }] };
}
