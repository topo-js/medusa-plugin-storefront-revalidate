import { verifySignature } from "../../../utils/signature";
import StorefrontRevalidateModuleService from "../service";

const logger = { warn: jest.fn() } as any;

type Sent = { url: string; headers: Record<string, string>; body: string };

describe("StorefrontRevalidateModuleService", () => {
  const sent: Sent[] = [];
  let status = 200;

  beforeEach(() => {
    sent.length = 0;
    status = 200;
    jest
      .spyOn(global, "fetch")
      .mockImplementation(async (url, init?: RequestInit) => {
        sent.push({
          url: String(url),
          headers: init?.headers as Record<string, string>,
          body: init?.body as string,
        });

        return new Response("{}", { status });
      });
  });

  afterEach(() => jest.restoreAllMocks());

  const service = (options = {}) =>
    new StorefrontRevalidateModuleService(
      { logger },
      { storefrontUrl: "https://shop.test", secret: "s3cret", ...options },
    );

  it("sends a signed request with the unique tags", async () => {
    await expect(
      service().revalidate(["products", "regions", "products"]),
    ).resolves.toEqual(["products", "regions"]);

    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("https://shop.test/api/revalidate");
    expect(JSON.parse(sent[0].body)).toEqual({
      tags: ["products", "regions"],
    });
    await expect(
      verifySignature({
        secret: "s3cret",
        body: sent[0].body,
        signature: sent[0].headers["x-medusa-signature"],
        timestamp: sent[0].headers["x-medusa-timestamp"],
      }),
    ).resolves.toBe(true);
  });

  it("splits more than 50 tags into several requests", async () => {
    const tags = Array.from({ length: 120 }, (_, i) => `product-${i}`);

    await service({ path: "/hooks/cache" }).revalidate(tags);

    expect(sent.map((s) => JSON.parse(s.body).tags.length)).toEqual([
      50, 50, 20,
    ]);
    expect(sent[0].url).toBe("https://shop.test/hooks/cache");
  });

  it("sends nothing without a URL or secret, or without tags", async () => {
    await expect(
      service({ secret: undefined }).revalidate(["products"]),
    ).resolves.toEqual([]);
    await expect(service().revalidate([])).resolves.toEqual([]);

    expect(sent).toHaveLength(0);
    expect(logger.warn).toHaveBeenCalled();
  });

  it("throws when the storefront answers with an error", async () => {
    status = 401;

    await expect(service().revalidate(["products"])).rejects.toThrow(
      "answered 401",
    );
  });
});
