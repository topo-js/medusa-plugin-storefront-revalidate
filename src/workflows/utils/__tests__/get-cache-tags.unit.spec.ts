import {
  type CacheTagsQuery,
  getCacheTags,
  MAX_PRODUCTS_PER_REVALIDATION,
} from "../get-cache-tags";

type Row = Record<string, any>;

// A Query that answers from in-memory tables and records each call.
const fakeQuery = (tables: Record<string, Row[]>) => {
  const calls: Record<string, unknown>[] = [];
  const query: CacheTagsQuery = {
    graph: async (args) => {
      calls.push(args);
      const rows = tables[args.entity as string] ?? [];
      const filters = (args.filters ?? {}) as Record<string, string[]>;
      const [[field, values]] = Object.entries(filters);

      return { data: rows.filter((row) => values.includes(row[field])) };
    },
  };

  return { query, calls };
};

const products = [
  { id: "prod_1", handle: "te-verde" },
  { id: "prod_2", handle: "cafe" },
];

describe("getCacheTags", () => {
  it("passes tags through and drops duplicates", async () => {
    const { query } = fakeQuery({});

    await expect(
      getCacheTags(query, { tags: ["brands", "brands", "blog"] }),
    ).resolves.toEqual(["brands", "blog"]);
  });

  it("returns no tags without input", async () => {
    const { query } = fakeQuery({});

    await expect(getCacheTags(query, undefined)).resolves.toEqual([]);
  });

  it("tags changed products by id and handle, plus the listings", async () => {
    const { query, calls } = fakeQuery({ product: products });

    await expect(
      getCacheTags(query, {
        references: [{ entity: "product", ids: ["prod_1"] }],
      }),
    ).resolves.toEqual(["product-list", "product-prod_1", "product-te-verde"]);
    expect(calls[0]).toMatchObject({ entity: "product", withDeleted: true });
  });

  it("finds the product of a variant, price set, stock level or reservation", async () => {
    const { query } = fakeQuery({
      product: products,
      product_variant: [{ id: "variant_1", product_id: "prod_1" }],
      price_set: [{ id: "pset_1", variant: { product_id: "prod_2" } }],
      inventory_level: [{ id: "ilev_1", inventory_item_id: "iitem_1" }],
      reservation_item: [{ id: "resitem_1", inventory_item_id: "iitem_1" }],
      inventory_item: [
        { id: "iitem_1", variants: [{ product_id: "prod_1" }, null] },
      ],
    });

    const tags = await getCacheTags(query, {
      references: [
        { entity: "product_variant", ids: ["variant_1"] },
        { entity: "price_set", ids: ["pset_1"] },
        { entity: "inventory_level", ids: ["ilev_1"] },
        { entity: "reservation_item", ids: ["resitem_1"] },
      ],
    });

    expect(tags.sort()).toEqual(
      [
        "product-list",
        "product-prod_1",
        "product-te-verde",
        "product-prod_2",
        "product-cafe",
      ].sort(),
    );
  });

  it("finds a price list's products through its prices", async () => {
    const { query } = fakeQuery({
      product: products,
      price: [
        { id: "price_1", price_set_id: "pset_1", price_list_id: "plist_1" },
        { id: "price_2", price_set_id: "pset_1", price_list_id: "plist_1" },
      ],
      price_set: [{ id: "pset_1", variant: { product_id: "prod_2" } }],
    });

    await expect(
      getCacheTags(query, {
        references: [{ entity: "price_list", ids: ["plist_1"] }],
      }),
    ).resolves.toEqual(["product-list", "product-prod_2", "product-cafe"]);
  });

  it("follows a translation to the record it translates", async () => {
    const { query } = fakeQuery({
      product: products,
      translation: [
        { id: "trans_1", reference: "product", reference_id: "prod_1" },
        {
          id: "trans_2",
          reference: "product_category",
          reference_id: "pcat_1",
        },
        { id: "trans_3", reference: "shipping_option", reference_id: "so_1" },
      ],
    });

    const tags = await getCacheTags(query, {
      references: [
        { entity: "translation", ids: ["trans_1", "trans_2", "trans_3"] },
      ],
    });

    expect(tags).toEqual([
      "categories",
      "product-list",
      "product-prod_1",
      "product-te-verde",
    ]);
  });

  it("tags categories, collections, regions, types and tags without reading them", async () => {
    const { query, calls } = fakeQuery({});

    await expect(
      getCacheTags(query, {
        references: [
          { entity: "product_category", ids: ["pcat_1"] },
          { entity: "product_collection", ids: ["pcol_1"] },
          { entity: "region", ids: ["reg_1"] },
          { entity: "product_type", ids: ["ptyp_1"] },
          { entity: "product_tag", ids: ["ptag_1"] },
        ],
      }),
    ).resolves.toEqual([
      "categories",
      "product-list",
      "collections",
      "regions",
      "products",
    ]);
    expect(calls).toHaveLength(0);
  });

  it("sends one products tag when too many products changed", async () => {
    const { query, calls } = fakeQuery({});
    const ids = Array.from(
      { length: MAX_PRODUCTS_PER_REVALIDATION + 1 },
      (_, i) => `prod_${i}`,
    );

    await expect(
      getCacheTags(query, { references: [{ entity: "product", ids }] }),
    ).resolves.toEqual(["products"]);
    expect(calls).toHaveLength(0);
  });
});
