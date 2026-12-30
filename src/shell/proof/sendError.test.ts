import { describe, expect, it } from "vitest";

import { SEND_FAILED, sendFailureText, waitingText, wrongAccountText } from "./sendError";
import { WrongAccount } from "./types";

describe("sendFailureText", () => {
  it("names the common reasons", () => {
    expect(sendFailureText(new Error("User rejected the request."))).toBe(SEND_FAILED.cancelled);
    expect(sendFailureText({ code: 4001, message: "User rejected the request." })).toBe(SEND_FAILED.cancelled); // Stellar kit
    expect(sendFailureText(new Error("Transaction simulation failed: insufficient lamports"))).toBe(SEND_FAILED.noFunds);
    expect(sendFailureText(new Error("Attempt to debit an account but found no record of a prior credit."))).toBe(SEND_FAILED.noFunds);
    expect(sendFailureText(new Error("x", { cause: "only ROOF pool transactions are relayed" }))).toBe(SEND_FAILED.refused);
  });
  it("falls back to the general line, never echoing the raw error", () => {
    const out = sendFailureText(new Error("fetch failed https://rpc.example/abc"));
    expect(out).toBe(SEND_FAILED.other);
    expect(out).not.toMatch(/http|example/);
  });
  it("reads our relay's refusal from the kit's HTTP 400", () => {
    const e = Object.assign(new Error("Solana error #8100002"), { context: { statusCode: 400 } });
    expect(sendFailureText(e)).toBe(SEND_FAILED.refused);
  });
});

describe("wrongAccountText", () => {
  const short = (a: string) => a.slice(0, 4);
  it("names the account the wallet is on and says the send starts by itself when it can watch", () => {
    const e = new WrongAccount("Gt4sWANT", "AbcdHAVE", () => () => undefined);
    expect(wrongAccountText(e, "Solflare", short)).toBe("Solflare is on Abcd. Switch to Gt4s in Solflare: the send starts by itself.");
  });
  it("asks for a second click when the wallet can't announce switches", () => {
    expect(wrongAccountText(new WrongAccount("Gt4sWANT"), "Varial", short)).toBe("Switch to Gt4s in Varial, then try again.");
  });
});

describe("waitingText", () => {
  it("tells the user to look in the wallet for a connect prompt first", () => {
    expect(waitingText("Rainbow")).toBe("Open Rainbow. If it asks to connect, approve that first, then approve the send.");
    expect(waitingText()).toMatch(/^Open your wallet\./);
  });
});
