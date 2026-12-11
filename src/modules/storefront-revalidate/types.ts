export type StorefrontRevalidateModuleOptions = {
  // The storefront's base URL, e.g. https://shop.example.com. Without it (or
  // without `secret`) nothing is sent and the storefront relies on its own expiry.
  storefrontUrl?: string;
  // Shared with the storefront's route handler. Signs every request (HMAC-SHA256).
  secret?: string;
  // Path of the storefront's route handler. Default: /api/revalidate
  path?: string;
  // Milliseconds before a request is aborted. Default: 10000
  timeoutMs?: number;
};

// Body of the webhook the storefront receives.
export type RevalidatePayload = {
  tags: string[];
};
