import { createServer, type Server } from "http";
import path from "path";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { createRevalidateHandler } from "@topo-js/medusa-plugin-storefront-revalidate/storefront";
import { createAdminHeaders } from "../helpers/auth";

jest.setTimeout(120 * 1000);

type Headers = { headers: Record<string, string> };

const PORT = 9555;
const SECRET = "test-revalidate-secret";

// Set before the runner loads medusa-config.ts: its `env` option is applied
// only after the config is read, so the plugin options would be empty.
process.env.STOREFRONT_URL = `http://localhost:${PORT}`;
process.env.STOREFRONT_REVALIDATE_SECRET = SECRET;

// Tags the fake storefront accepted, through the plugin's own route handler.
const revalidated = new Set<string>();
const handler = createRevalidateHandler({
  secret: SECRET,
  revalidateTag: (tag) => {
    revalidated.add(tag);
  },
});

let storefront: Server;

beforeAll(async () => {
  storefront = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(chunk as Buffer);
    }

    const response = await handler(
      new Request(`http://localhost:${PORT}${req.url}`, {
        method: req.method,
        headers: req.headers as Record<string, string>,
        body: Buffer.concat(chunks),
      }),
    );

    res.writeHead(response.status).end(await response.text());
  });

  await new Promise<void>((done) => storefront.listen(PORT, done));
});

afterAll(async () => {
  await new Promise((done) => storefront.close(done));
});

// Subscribers run after the request returns.
const eventually = async (check: () => void) => {
  for (let i = 0; ; i++) {
    try {
      return check();
    } catch (e) {
      if (i > 40) {
        throw e;
      }

      await new Promise((r) => setTimeout(r, 250));
    }
  }
};

medusaIntegrationTestRunner({
  cwd: path.join(__dirname, "../app"),
  testSuite: ({ api, getContainer }) => {
    describe("Storefront revalidate", () => {
      let admin: Headers;

      beforeEach(async () => {
        admin = await createAdminHeaders(getContainer());
        revalidated.clear();
      });

      it("revalidates a product's page and the listings when it changes", async () => {
        const {
          data: { product },
        } = await api.post(
          "/admin/products",
          {
            title: "Té verde",
            handle: "te-verde",
            options: [{ title: "Size", values: ["S"] }],
            variants: [{ title: "S", options: { Size: "S" }, prices: [] }],
          },
          admin,
        );

        await eventually(() =>
          expect([...revalidated]).toEqual(
            expect.arrayContaining([
              "product-list",
              `product-${product.id}`,
              "product-te-verde",
            ]),
          ),
        );

        revalidated.clear();
        await api.post(
          `/admin/products/${product.id}`,
          { title: "Té verde bio" },
          admin,
        );

        await eventually(() =>
          expect([...revalidated]).toContain("product-te-verde"),
        );
      });

      it("revalidates categories when a category changes", async () => {
        await api.post(
          "/admin/product-categories",
          { name: "Infusiones" },
          admin,
        );

        await eventually(() =>
          expect([...revalidated]).toEqual(
            expect.arrayContaining(["categories", "product-list"]),
          ),
        );
      });

      it("revalidates a variant's product when its price list changes", async () => {
        const {
          data: { product },
        } = await api.post(
          "/admin/products",
          {
            title: "Café",
            handle: "cafe",
            options: [{ title: "Size", values: ["S"] }],
            variants: [
              {
                title: "S",
                options: { Size: "S" },
                prices: [{ currency_code: "eur", amount: 10 }],
              },
            ],
          },
          admin,
        );

        await eventually(() =>
          expect([...revalidated]).toContain("product-cafe"),
        );
        revalidated.clear();

        await api.post(
          "/admin/price-lists",
          {
            title: "Black Friday",
            description: "Sale",
            type: "sale",
            prices: [
              {
                variant_id: product.variants[0].id,
                currency_code: "eur",
                amount: 8,
              },
            ],
          },
          admin,
        );

        await eventually(() =>
          expect([...revalidated]).toContain("product-cafe"),
        );
      });
    });
  },
});
