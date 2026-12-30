import { expect, it } from "vitest";
import { tellAsks } from "./asking";
import type { Ask } from "./asking";
import type { Payer } from "./pool";

const said = (a: Ask) => `${a.n}${a.open ? " asks" : " answered"}`;

it("counts Ethereum's two sends, and nothing else it asks the wallet app", async () => {
  const log: string[] = [];
  const p = tellAsks({ evmRequest: async (m: string) => { log.push(m); return "0x1"; } } as unknown as Payer, 0, (a) => log.push(said(a)));
  for (const m of ["eth_accounts", "eth_sendTransaction", "eth_sendTransaction"]) await p.evmRequest(m);
  expect(log).toEqual(["eth_accounts", "1 asks", "eth_sendTransaction", "1 answered", "2 asks", "eth_sendTransaction", "2 answered"]);
});
it("a retry after the first send starts at 2, and a refusal ends the asking", async () => {
  const log: string[] = [];
  const p = tellAsks({ evmRequest: async () => { throw new Error("refused"); } } as unknown as Payer, 1, (a) => log.push(said(a)));
  await expect(p.evmRequest("eth_sendTransaction")).rejects.toThrow("refused");
  expect(log).toEqual(["2 asks", "2 answered"]);
});
