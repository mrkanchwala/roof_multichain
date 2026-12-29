import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./http";
import { finishing, forgetHome, sentHome, waitingHome } from "./pendingHome";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k),
});
const no = async () => Promise.reject(new Error("User rejected"));
beforeEach(() => store.clear());

describe("transfers waiting for their last signature", () => {
  it("remembers one that was refused, for that wallet and pool only, until it is through", async () => {
    await expect(finishing("stellar", "A", "tx1", no)).rejects.toThrow("rejected");
    expect([waitingHome("stellar", "A"), waitingHome("stellar", "B"), waitingHome("solana", "A")]).toEqual(["tx1", null, null]);
    expect(await finishing("stellar", "A", "tx1", async () => "ok")).toBe("ok");
    expect(waitingHome("stellar", "A")).toBeNull();
    expect([...store.keys()]).toEqual(["roof-home-over:stellar:A"]);
  });
  it("is saved before the step starts, and not offered while it runs", async () => {
    await finishing("stellar", "A", "tx1", async () => {
      expect([...store.values()]).toEqual(['["tx1"]']);
      expect(waitingHome("stellar", "A")).toBeNull();
    });
  });
  it("keeps several, oldest first, and can be hidden", async () => {
    for (const tx of ["tx1", "tx2"]) await finishing("stellar", "A", tx, no).catch(() => undefined);
    expect(waitingHome("stellar", "A")).toBe("tx1");
    forgetHome("stellar", "A", "tx1");
    expect(waitingHome("stellar", "A")).toBe("tx2");
  });
});

// 29 Dec, real money: the server's answer to the first signature never reached the phone, so nobody asked for the second.
describe("a transfer this browser never heard of", () => {
  const trail = { pool: "stellar", address: "A", api: "" };
  const server = vi.fn();
  const answer = (txs: string[], status = 200) => new Response(JSON.stringify(status === 200 ? { txs } : { detail: "UNKNOWN" }), { status });
  let front: (() => void)[] = [];
  beforeEach(() => {
    front = [];
    server.mockReset();
    vi.stubGlobal("fetch", server);
    vi.stubGlobal("document", { visibilityState: "visible", removeEventListener: () => undefined, addEventListener: (_: string, f: () => void) => front.push(f) });
  });

  it("is found when the connection broke, and the action goes on with it", async () => {
    server.mockResolvedValueOnce(answer(["old"])).mockImplementation(async () => answer(["new", "old"]));
    const around = await sentHome(trail);
    expect(await around(async () => Promise.reject(new TypeError("Load failed")))).toBe("new");
  });
  it("is found when the page is back in front and the request never ends", async () => {
    server.mockResolvedValueOnce(answer([])).mockImplementation(async () => answer(["new"]));
    const around = await sentHome(trail);
    const going = around(() => new Promise<string>(() => undefined));
    front.forEach((f) => f());
    expect(await going).toBe("new");
  });
  it("a refusal is a real answer: said at once, nothing looked up", async () => {
    server.mockResolvedValueOnce(answer([]));
    const around = await sentHome(trail);
    await expect(around(async () => Promise.reject(new ApiError(422, "TX_FAILED: x")))).rejects.toThrow("TX_FAILED");
    expect(server).toHaveBeenCalledTimes(1);
  });
  it("an old transfer is never taken for the new one when the list couldn't be read before", async () => {
    server.mockResolvedValueOnce(answer([], 500)).mockImplementation(async () => answer(["old"]));
    const around = await sentHome(trail);
    await expect(around(async () => Promise.reject(new TypeError("Load failed")))).rejects.toThrow("Load failed");
  });
});
