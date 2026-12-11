import type { RevalidatePayload } from "../modules/storefront-revalidate/types";
import { MAX_TAGS_PER_REQUEST } from "../utils/cache-tags";
import {
  DEFAULT_TOLERANCE_SECONDS,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  verifySignature,
} from "../utils/signature";

// Storefront entry: @topo-js/medusa-plugin-storefront-revalidate/storefront.
// The route handler that receives the backend's webhook, and the cache tags to
// put on the storefront's fetches. Web standard Request/Response only, no Medusa
// or Next.js imports: pass Next's revalidateTag (or your framework's) in.

export type { RevalidatePayload } from "../modules/storefront-revalidate/types";
export {
  cacheTags,
  MAX_TAGS_PER_REQUEST,
  type ProductCacheKey,
  productTag,
  STOREFRONT_CACHE_TAGS,
} from "../utils/cache-tags";

export {
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  verifySignature,
} from "../utils/signature";

const MAX_TAG_LENGTH = 256;

export type RevalidateHandlerOptions = {
  // Same value as the plugin's `secret` option in medusa-config.ts.
  secret: string | undefined;
  // Drops one tag, e.g. (tag) => revalidateTag(tag, { expire: 0 }) in Next.js 16.
  revalidateTag: (tag: string) => void | Promise<void>;
  // Seconds a request stays valid. Default: 300
  toleranceSeconds?: number;
};

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const isTagList = (tags: unknown): tags is string[] =>
  Array.isArray(tags) &&
  tags.length > 0 &&
  tags.length <= MAX_TAGS_PER_REQUEST &&
  tags.every(
    (tag) => typeof tag === "string" && !!tag && tag.length <= MAX_TAG_LENGTH,
  );

// A POST route handler: checks the signature, then drops each tag.
// app/api/revalidate/route.ts: export const POST = createRevalidateHandler({ ... })
export function createRevalidateHandler({
  secret,
  revalidateTag,
  toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
}: RevalidateHandlerOptions): (request: Request) => Promise<Response> {
  return async (request) => {
    const body = await request.text();

    const valid = await verifySignature({
      secret: secret ?? "",
      body,
      signature: request.headers.get(SIGNATURE_HEADER),
      timestamp: request.headers.get(TIMESTAMP_HEADER),
      toleranceSeconds,
    });

    if (!valid) {
      return json({ message: "Unauthorized" }, 401);
    }

    let tags: unknown;
    try {
      tags = (JSON.parse(body) as Partial<RevalidatePayload> | null)?.tags;
    } catch {
      tags = undefined;
    }

    if (!isTagList(tags)) {
      return json(
        {
          message: `Expected { tags: string[] } (1-${MAX_TAGS_PER_REQUEST} tags)`,
        },
        400,
      );
    }

    for (const tag of tags) {
      await revalidateTag(tag);
    }

    return json({ revalidated: tags }, 200);
  };
}
