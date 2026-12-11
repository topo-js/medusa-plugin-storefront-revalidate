import { sign } from "../../utils/signature";
import {
  createRevalidateHandler,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
} from "..";

const secret = "s3cret";

const signedRequest = async (
  body: string,
  { key = secret, timestamp = Math.floor(Date.now() / 1000) } = {},
) =>
  new Request("http://localhost/api/revalidate", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [TIMESTAMP_HEADER]: String(timestamp),
      [SIGNATURE_HEADER]: await sign(key, timestamp, body),
    },
    body,
  });

describe("createRevalidateHandler", () => {
  const revalidated: string[] = [];
  const handler = createRevalidateHandler({
    secret,
    revalidateTag: (tag) => {
      revalidated.push(tag);
    },
  });

  beforeEach(() => {
    revalidated.length = 0;
  });

  it("revalidates each tag of a signed request", async () => {
    const response = await handler(
      await signedRequest(JSON.stringify({ tags: ["products", "regions"] })),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      revalidated: ["products", "regions"],
    });
    expect(revalidated).toEqual(["products", "regions"]);
  });

  it("refuses a request signed with another secret or too old", async () => {
    const body = JSON.stringify({ tags: ["products"] });

    expect(
      (await handler(await signedRequest(body, { key: "other" }))).status,
    ).toBe(401);
    expect(
      (
        await handler(
          await signedRequest(body, {
            timestamp: Math.floor(Date.now() / 1000) - 3600,
          }),
        )
      ).status,
    ).toBe(401);
    expect(revalidated).toEqual([]);
  });

  it("refuses everything when no secret is set", async () => {
    const open = createRevalidateHandler({
      secret: undefined,
      revalidateTag: () => {
        throw new Error("must not run");
      },
    });

    const response = await open(
      await signedRequest(JSON.stringify({ tags: ["products"] }), {
        key: "anything",
      }),
    );

    expect(response.status).toBe(401);
  });

  it("refuses a body without 1-50 string tags", async () => {
    for (const body of [
      "not json",
      JSON.stringify({}),
      JSON.stringify({ tags: [] }),
      JSON.stringify({ tags: [1] }),
      JSON.stringify({ tags: Array.from({ length: 51 }, (_, i) => `t${i}`) }),
    ]) {
      expect((await handler(await signedRequest(body))).status).toBe(400);
    }

    expect(revalidated).toEqual([]);
  });
});
