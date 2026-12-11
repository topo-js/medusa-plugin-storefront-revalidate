import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { REVALIDATE_EVENTS, revalidateInputForEvent } from "../utils/events";
import { revalidateStorefrontWorkflow } from "../workflows/revalidate-storefront";

// After a change in the admin, an import or a sync, tells the storefront which
// cached data to drop: products (and their variants, prices, price lists, stock
// and translations), categories, collections, product types and tags, regions.
export default async function storefrontRevalidateHandler({
  event: { name, data },
  container,
}: SubscriberArgs<unknown>) {
  const input = revalidateInputForEvent(name, data);
  if (!input) {
    return;
  }

  await revalidateStorefrontWorkflow(container).run({ input });
}

export const config: SubscriberConfig = {
  event: REVALIDATE_EVENTS,
  // Explicit id: Medusa otherwise infers it from the function name, which could
  // collide with a project's own subscriber.
  context: { subscriberId: "storefront-revalidate" },
};
