# @topo-js/medusa-plugin-storefront-revalidate

Medusa 2 plugin that keeps a storefront's cache fresh. When a product, price, price list, stock level, category, collection, product type or tag, region or translation changes, it sends the storefront a signed webhook with only the cache tags that change affects. A ready-made route handler for the storefront checks the signature and drops those tags.

Medusa's Next.js starter caches store data on purpose (`cache: "force-cache"`), and [the official guide](https://docs.medusajs.com/resources/nextjs-starter/guides/revalidate-cache) leaves revalidation to you: a subscriber for `product.updated` only, calling an unprotected route that revalidates by path. This plugin covers every change that shows up in the store, tags pages one product at a time, and refuses unsigned or replayed requests.

## Install

In the Medusa backend:

```bash
npm install @topo-js/medusa-plugin-storefront-revalidate
```

```ts
// medusa-config.ts
module.exports = defineConfig({
  // ...
  plugins: [
    {
      resolve: "@topo-js/medusa-plugin-storefront-revalidate",
      options: {
        storefrontUrl: process.env.STOREFRONT_URL, // https://shop.example.com
        secret: process.env.STOREFRONT_REVALIDATE_SECRET, // openssl rand -hex 32
      },
    },
  ],
});
```

| Option          | Default           | What                                                                                   |
| --------------- | ----------------- | -------------------------------------------------------------------------------------- |
| `storefrontUrl` |                   | The storefront's base URL. Without it or `secret`, nothing is sent (a warning at boot) |
| `secret`        |                   | Shared with the storefront; signs every request                                        |
| `path`          | `/api/revalidate` | Path of the storefront's route handler                                                 |
| `timeoutMs`     | `10000`           | Milliseconds before a request is aborted                                               |

No migrations: the plugin has no tables.

## Storefront (Next.js)

Install the same package in the storefront. The `/storefront` entry has no Medusa or Next.js imports, so it adds nothing else.

### 1. The route handler

```ts
// src/app/api/revalidate/route.ts
import { revalidateTag } from "next/cache";
import { createRevalidateHandler } from "@topo-js/medusa-plugin-storefront-revalidate/storefront";

export const POST = createRevalidateHandler({
  secret: process.env.REVALIDATE_SECRET, // same value as the backend's secret
  // Next.js 16: expire now, so the next visit renders fresh data.
  revalidateTag: (tag) => revalidateTag(tag, { expire: 0 }),
  // Next.js 15: revalidateTag: (tag) => revalidateTag(tag),
});
```

It answers `401` to a request without a valid signature (or when `secret` is not set), `400` to a body that isn't `{ tags: string[] }` with 1 to 50 tags, and `200 { revalidated: [...] }` otherwise.

### 2. Tag your fetches

The starter tags its fetches per visitor (`products-<cache id>` from the `_medusa_cache_id` cookie), so the backend can't name them. Add the plugin's tags next to them, and keep a `revalidate` time as a safety net for changes no event announces:

```ts
// src/lib/data/products.ts
import { cacheTags } from "@topo-js/medusa-plugin-storefront-revalidate/storefront";

const handle =
  typeof queryParams?.handle === "string" ? queryParams.handle : null;
const { tags = [] } = (await getCacheOptions("products")) as {
  tags?: string[];
};

const next = {
  revalidate: 3600,
  tags: [
    ...tags,
    ...(handle ? cacheTags.product({ handle }) : cacheTags.productList()),
  ],
};
```

| Fetch                                | Tags                                | Value                                          |
| ------------------------------------ | ----------------------------------- | ---------------------------------------------- |
| One product (page, by id or handle)  | `cacheTags.product({ id, handle })` | `products`, `product-<id>`, `product-<handle>` |
| Any list of products (home, search…) | `cacheTags.productList()`           | `products`, `product-list`                     |
| Categories                           | `cacheTags.categories()`            | `categories`                                   |
| Collections                          | `cacheTags.collections()`           | `collections`                                  |
| Regions                              | `cacheTags.regions()`               | `regions`                                      |

## What it revalidates

| Change (events)                                                                           | Tags sent                                                              |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Product (`product.*`)                                                                     | `product-list`, `product-<id>`, `product-<handle>`                     |
| Variant, including its prices (`product-variant.*`)                                       | its product's tags                                                     |
| Price list prices (`price-list.prices_added`, `prices_updated`, `prices_removed`)         | the products of those prices                                           |
| Price list (`price-list.created`, `price-list.updated`) and its start or end date passing | the products in the list                                               |
| Price list deleted (`price-list.deleted`)                                                 | `products` (its prices are gone, so its products can't be found)       |
| Stock (`inventory-item.*`, `inventory-level.*`, `reservation-item.*`)                     | the products of those inventory items                                  |
| Category (`product-category.*`)                                                           | `categories`, `product-list`                                           |
| Collection (`product-collection.*`)                                                       | `collections`, `product-list`                                          |
| Product type or tag (`product-type.*`, `product-tag.*`)                                   | `products`                                                             |
| Region (`region.*`)                                                                       | `regions`, `products`                                                  |
| Translation (`translation.*`)                                                             | the tags of the product, variant, category or collection it translates |

Deleted records are read with `withDeleted`, so their pages are dropped too. When more than 100 products change at once (a large price list, a sync), one `products` tag replaces their individual tags. Requests carry at most 50 tags; more are split into several requests.

A scheduled job (`storefront-revalidate-price-list-dates`, every 5 minutes) catches price lists that start or end on a date, which changes prices with no event.

A failed request is retried 3 times, 30 seconds apart. The change is saved either way, and the storefront's own `revalidate` time catches up.

## Webhook

`POST <storefrontUrl><path>` with body `{"tags": ["product-list", "product-te-verde"]}` and these headers:

| Header               | Value                                                               |
| -------------------- | ------------------------------------------------------------------- |
| `x-medusa-timestamp` | Unix time in seconds                                                |
| `x-medusa-signature` | `sha256=` + hex HMAC-SHA256 of `<timestamp>.<body>` with the secret |

The handler refuses requests more than 5 minutes old or new (`toleranceSeconds`). For another framework, call `verifySignature({ secret, body, signature, timestamp })` from the `/storefront` entry, or use `createRevalidateHandler` with any `(Request) => Response` router.

## Workflows

```ts
import { revalidateStorefrontWorkflow } from "@topo-js/medusa-plugin-storefront-revalidate/workflows";

const { result } = await revalidateStorefrontWorkflow(container).run({
  input: {
    tags: ["brands"],
    references: [{ entity: "product", ids: ["prod_123"] }],
  },
});
// result: the tags sent, e.g. ["brands", "product-list", "product-prod_123", "product-te-verde"]
```

| Workflow                       | Input                                                                                                                                                                                                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `revalidateStorefrontWorkflow` | `tags?` (sent as they are), `references?` (`{ entity, ids }[]`, entity one of `product`, `product_variant`, `product_category`, `product_collection`, `product_type`, `product_tag`, `price_list`, `price_set`, `inventory_item`, `inventory_level`, `reservation_item`, `region`, `translation`) |

Steps: `getStorefrontCacheTagsStep` (works out the tags of the records) and `revalidateStorefrontStep` (sends them).

## Extend

Revalidate your own models' pages with a subscriber that runs the workflow:

```ts
// src/subscribers/brand-revalidate.ts
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { revalidateStorefrontWorkflow } from "@topo-js/medusa-plugin-storefront-revalidate/workflows";

export default async function brandRevalidateHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  await revalidateStorefrontWorkflow(container).run({
    input: { tags: ["brands", `brand-${data.id}`] },
  });
}

export const config: SubscriberConfig = {
  event: ["brand.created", "brand.updated", "brand.deleted"],
};
```

The storefront tags its brand fetches with the same strings.

## Development

```bash
npm install
npm run build                       # medusa plugin:build, into .medusa/server
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration:http       # needs Postgres and a build; CI runs it on every push
```

The HTTP integration tests boot a bare Medusa app (`integration-tests/app/medusa-config.ts`) that loads the plugin from its build, with a fake storefront on port 9555 that uses the plugin's own route handler. Run `npm run build` first. They create their own database with `DB_HOST`, `DB_PORT`, `DB_USERNAME` and `DB_PASSWORD`.

To try it in a Medusa app while developing, run `npx medusa plugin:publish` here and `npx medusa plugin:add @topo-js/medusa-plugin-storefront-revalidate` in the app, then `npm run dev` here to rebuild on change.

## Release

```bash
npm version minor        # or patch / major
git push --follow-tags   # the Release workflow publishes the tag to npm
```

The workflow publishes with npm [Trusted Publishing](https://docs.npmjs.com/trusted-publishers), no token: the package's settings on npmjs.com trust this repository and `release.yml`.

## License

MIT
