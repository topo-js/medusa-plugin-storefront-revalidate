import { cacheTags, changedProductTags, productTag } from "../cache-tags";

describe("cacheTags", () => {
  it("tags a product page with products and each key given", () => {
    expect(cacheTags.product({ id: "prod_1", handle: "te-verde" })).toEqual([
      "products",
      "product-prod_1",
      "product-te-verde",
    ]);
    expect(cacheTags.product({ handle: "te-verde", id: null })).toEqual([
      "products",
      "product-te-verde",
    ]);
  });

  it("tags listings apart from product pages", () => {
    expect(cacheTags.productList()).toEqual(["products", "product-list"]);
    expect(cacheTags.categories()).toEqual(["categories"]);
    expect(cacheTags.collections()).toEqual(["collections"]);
    expect(cacheTags.regions()).toEqual(["regions"]);
  });
});

describe("changedProductTags", () => {
  it("drops the products' pages and every listing, never all products", () => {
    expect(
      changedProductTags([
        { id: "prod_1", handle: "a" },
        { id: "prod_2", handle: "b" },
        { id: "prod_1", handle: "a" },
      ]),
    ).toEqual([
      "product-list",
      productTag("prod_1"),
      productTag("a"),
      productTag("prod_2"),
      productTag("b"),
    ]);
  });
});
