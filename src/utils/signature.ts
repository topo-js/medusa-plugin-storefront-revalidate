// Signs and checks the revalidation webhook with HMAC-SHA256 over
// "<timestamp>.<body>". Web Crypto only, so it runs in Node 20+, the Edge
// runtime and the browser alike. No Medusa imports: the storefront uses it.

export const SIGNATURE_HEADER = "x-medusa-signature";
export const TIMESTAMP_HEADER = "x-medusa-timestamp";

// Requests older or newer than this are refused, so a captured request can't
// be replayed later.
export const DEFAULT_TOLERANCE_SECONDS = 300;

const encoder = new TextEncoder();

const toHex = (buffer: ArrayBuffer): string =>
  Array.from(new Uint8Array(buffer), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

export async function sign(
  secret: string,
  timestamp: number,
  body: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${timestamp}.${body}`),
  );

  return `sha256=${toHex(mac)}`;
}

// Compares every character, so the time taken doesn't tell how much matched.
const safeEqual = (a: string, b: string): boolean => {
  if (a.length !== b.length) {
    return false;
  }

  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }

  return diff === 0;
};

export type VerifySignatureInput = {
  secret: string;
  body: string;
  signature: string | null | undefined;
  timestamp: string | null | undefined;
  toleranceSeconds?: number;
  now?: number;
};

export async function verifySignature({
  secret,
  body,
  signature,
  timestamp,
  toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
  now = Date.now(),
}: VerifySignatureInput): Promise<boolean> {
  if (!secret || !signature || !timestamp || !/^\d+$/.test(timestamp)) {
    return false;
  }

  const seconds = Number(timestamp);
  if (Math.abs(now / 1000 - seconds) > toleranceSeconds) {
    return false;
  }

  return safeEqual(await sign(secret, seconds, body), signature);
}
