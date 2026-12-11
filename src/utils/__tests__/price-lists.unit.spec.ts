import { priceListsCrossingDate } from "../price-lists";

describe("priceListsCrossingDate", () => {
  const from = new Date("2026-12-02T10:00:00Z");
  const to = new Date("2026-12-02T10:10:00Z");

  it("keeps lists that start or end in (from, to]", () => {
    const lists = [
      { id: "starts", starts_at: "2026-12-02T10:05:00Z" },
      { id: "ends", ends_at: new Date("2026-12-02T10:10:00Z") },
      { id: "at-from", starts_at: "2026-12-02T10:00:00Z" },
      { id: "later", starts_at: "2026-12-02T11:00:00Z" },
      { id: "no-dates", starts_at: null, ends_at: null },
    ];

    expect(
      priceListsCrossingDate(lists, from, to).map((list) => list.id),
    ).toEqual(["starts", "ends"]);
  });
});
