// The site derives the same CCTP addresses as the backend: both read config/solana-vectors/cctp_addresses.txt
// (backend/tests/test_solana_cctp_vectors.py checks the backend side).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POOL } from "../pool";
import { poolAddress } from "../program";
import { toHexString } from "../../../shared/poll";
import { authorityAddress, DOMAIN, inboxAddress, ownerAccounts, sep53Message } from "./addresses";
import type { HomeKind, Mode } from "./addresses";

const rows = readFileSync(new URL("../../../../../config/solana-vectors/cctp_addresses.txt", import.meta.url), "utf8")
  .split("\n").filter((l) => l.trim() && !l.startsWith("#")).map((l) => l.trim().split(/\s+/));
const one = (tag: string) => rows.filter((r) => r[0] === tag);

describe("CCTP addresses (cross-language vectors)", () => {
  it("pool, authority and both inboxes", async () => {
    expect(await poolAddress()).toBe(one("pool")[0][1]);
    expect(await authorityAddress()).toBe(one("authority")[0][1]);
    for (const [, mode, want] of one("inbox")) expect(await inboxAddress(mode as Mode)).toBe(want);
  });

  it("each owner's identity, account and held account", async () => {
    for (const [, owner, mode, identity, account, held] of one("owner")) {
      const kind: HomeKind = owner.startsWith("0x") ? "evm" : "stellar";
      expect(await ownerAccounts(kind, owner, mode as Mode)).toEqual({ identity, account, held });
    }
  });

  it("the SEP-53 message a Stellar wallet signs", async () => {
    const [, digest, want] = one("sep53")[0];
    expect(toHexString(await sep53Message(digest))).toBe(want);
  });

  it("the domains match the Circle values the page burns with", () => {
    expect(DOMAIN).toEqual(POOL.cctpDomains);
  });
});
