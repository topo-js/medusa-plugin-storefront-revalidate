import { REVALIDATE_EVENTS, revalidateInputForEvent } from "../events";

describe("REVALIDATE_EVENTS", () => {
  it("covers products, prices, stock, catalog, regions and translations", () => {
    expect(REVALIDATE_EVENTS).toEqual(
      expect.arrayContaining([
        "product.updated",
        "product-variant.deleted",
        "product-category.created",
        "product-collection.updated",
        "product-type.updated",
        "product-tag.deleted",
        "price-list.prices_updated",
        "inventory-level.updated",
        "reservation-item.created",
        "region.updated",
        "translation.updated",
      ]),
    );
  });
});

describe("revalidateInputForEvent", () => {
  it("maps an event to the record its id points to", () => {
    expect(
      revalidateInputForEvent("product.updated", { id: "prod_1" }),
    ).toEqual({ references: [{ entity: "product", ids: ["prod_1"] }] });
    expect(
      revalidateInputForEvent("inventory-level.updated", {
        id: "ilev_1",
        order_id: "order_1",
      }),
    ).toEqual({ references: [{ entity: "inventory_level", ids: ["ilev_1"] }] });
  });

  it("accepts a list of payloads or a list of ids", () => {
    expect(
      revalidateInputForEvent("product-variant.updated", [
        { id: "variant_1" },
        { id: "variant_2" },
      ]),
    ).toEqual({
      references: [
        { entity: "product_variant", ids: ["variant_1", "variant_2"] },
      ],
    });
    expect(
      revalidateInputForEvent("product.updated", { id: ["prod_1", "prod_2"] }),
    ).toEqual({
      references: [{ entity: "product", ids: ["prod_1", "prod_2"] }],
    });
  });

  it("uses the price sets of a price list's price events", () => {
    expect(
      revalidateInputForEvent("price-list.prices_added", {
        id: "plist_1",
        price_set_ids: ["pset_1", "pset_2"],
      }),
    ).toEqual({
      references: [{ entity: "price_set", ids: ["pset_1", "pset_2"] }],
    });
  });

  it("drops every product when a price list is deleted", () => {
    expect(
      revalidateInputForEvent("price-list.deleted", { id: "plist_1" }),
    ).toEqual({ tags: ["products"] });
  });

  it("ignores unknown events and payloads without ids", () => {
    expect(
      revalidateInputForEvent("order.placed", { id: "order_1" }),
    ).toBeNull();
    expect(revalidateInputForEvent("product.updated", {})).toBeNull();
    expect(revalidateInputForEvent("product.updated", null)).toBeNull();
  });
});
