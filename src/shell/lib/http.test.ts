import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, REQUEST_TIMEOUT, pollJson, postJson } from "./http";
import { makeFriendlyError, NOT_APPROVED } from "./friendly-error";

const friendly = makeFriendlyError({ own: [], hints: {}, patterns: [] });

describe("postJson", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("turns a timeout into REQUEST_TIMEOUT, which every pool's errors translate", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new DOMException("timed out", "TimeoutError")));
    const err = await postJson<never>("/claim", {}, 10).catch((e: Error) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe(REQUEST_TIMEOUT);
    expect(friendly(err).message).toMatch(/took too long to answer/);
  });

  it("passes the backend's reason through, and a non-text detail becomes the status line", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response(JSON.stringify({ detail: "WALLET_NOT_COVERED" }), { status: 400 })));
    expect((await postJson<never>("/claim", {}).catch((e: Error) => e)).message).toBe("WALLET_NOT_COVERED");
    vi.stubGlobal("fetch", () => Promise.resolve(new Response(JSON.stringify({ detail: [{ loc: ["x"] }] }), { status: 422 })));
    expect((await postJson<never>("/claim", {}).catch((e: Error) => e)).message).toBe("Request failed (422)");
  });
});

describe("pollJson (a wait loop on something already sent, B42)", () => {
  const answer = (status: number, body: unknown) => vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status }));

  it("no answer, a rate limit or a server error means ask again", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
    expect(await pollJson("/x", {})).toBeNull();
    for (const status of [429, 502, 503]) {
      answer(status, { detail: "busy" });
      expect(await pollJson("/x", {}), String(status)).toBeNull();
    }
  });
  it("a refusal is still a refusal", async () => {
    answer(422, { detail: "DEPOSIT_FAILED: no" });
    await expect(pollJson("/x", {})).rejects.toThrow("DEPOSIT_FAILED: no");
  });
  it("an answer comes back as is", async () => {
    answer(200, { status: "done" });
    expect(await pollJson("/x", {})).toEqual({ status: "done" });
  });
});

it("a wallet that only says cancelled (Solflare: refused, or its network warning) gets a sentence that helps", () => {
  expect(friendly({ code: 4001, message: "Transaction cancelled" }).message).toBe(NOT_APPROVED);
  expect(friendly(new Error("Transaction cancelled")).message).toBe(NOT_APPROVED);
  expect(friendly(new Error("The user closed the modal.")).cancelled).toBe(true);
});
