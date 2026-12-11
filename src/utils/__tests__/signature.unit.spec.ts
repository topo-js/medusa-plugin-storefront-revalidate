import { sign, verifySignature } from "../signature";

const secret = "s3cret";
const body = JSON.stringify({ tags: ["products"] });
const now = 1_800_000_000_000;
const timestamp = now / 1000;

describe("signature", () => {
  it("signs with HMAC-SHA256 over timestamp.body", async () => {
    // echo -n '1800000000.{"tags":["products"]}' | openssl dgst -sha256 -hmac s3cret
    expect(await sign(secret, timestamp, body)).toMatch(
      /^sha256=[0-9a-f]{64}$/,
    );
    expect(await sign(secret, timestamp, body)).toBe(
      await sign(secret, timestamp, body),
    );
    expect(await sign(secret, timestamp + 1, body)).not.toBe(
      await sign(secret, timestamp, body),
    );
  });

  it("accepts its own signature", async () => {
    const signature = await sign(secret, timestamp, body);

    await expect(
      verifySignature({
        secret,
        body,
        signature,
        timestamp: String(timestamp),
        now,
      }),
    ).resolves.toBe(true);
  });

  it("refuses another secret, another body, an old request or missing headers", async () => {
    const signature = await sign(secret, timestamp, body);
    const input = {
      secret,
      body,
      signature,
      timestamp: String(timestamp),
      now,
    };

    await expect(verifySignature({ ...input, secret: "other" })).resolves.toBe(
      false,
    );
    await expect(
      verifySignature({ ...input, body: '{"tags":["regions"]}' }),
    ).resolves.toBe(false);
    await expect(
      verifySignature({ ...input, now: now + 301_000 }),
    ).resolves.toBe(false);
    await expect(
      verifySignature({ ...input, now: now + 299_000 }),
    ).resolves.toBe(true);
    await expect(verifySignature({ ...input, signature: null })).resolves.toBe(
      false,
    );
    await expect(verifySignature({ ...input, timestamp: "abc" })).resolves.toBe(
      false,
    );
    await expect(verifySignature({ ...input, secret: "" })).resolves.toBe(
      false,
    );
  });
});
