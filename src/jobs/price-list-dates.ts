import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { priceListsCrossingDate } from "../utils";
import { revalidateStorefrontWorkflow } from "../workflows/revalidate-storefront";

// Twice the schedule, so a late run still sees the date. Revalidating a product
// twice only refreshes it twice.
const WINDOW_MS = 10 * 60 * 1000;

// A price list that starts or ends on a date changes prices with no event at
// all: this refreshes its products when the date passes. A date that passes
// while the server is down for longer than the window is missed.
export default async function storefrontRevalidatePriceListDatesJob(
  container: MedusaContainer,
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const { data: priceLists } = await query.graph({
    entity: "price_list",
    fields: ["id", "starts_at", "ends_at"],
  });

  const now = new Date();
  const due = priceListsCrossingDate(
    priceLists,
    new Date(now.getTime() - WINDOW_MS),
    now,
  );

  if (!due.length) {
    return;
  }

  await revalidateStorefrontWorkflow(container).run({
    input: {
      references: [
        { entity: "price_list", ids: due.map((priceList) => priceList.id) },
      ],
    },
  });
}

export const config = {
  name: "storefront-revalidate-price-list-dates",
  schedule: "*/5 * * * *",
};
