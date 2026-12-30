// @vitest-environment happy-dom
// What an action answered belongs to the wallet it ran for.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useActionFor } from "./useAction";
import type { ActionState } from "./useAction";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
let action: ActionState<string>;
let answer: () => Promise<string>;
function Panel({ address }: { address: string | null }) {
  action = useActionFor(address, () => answer());
  return null;
}
const root = createRoot(document.createElement("div"));
const as = (address: string | null) => act(async () => root.render(<Panel address={address} />));

it("another wallet never sees the last one's answer, and going back doesn't bring it back", async () => {
  for (const [say, seen] of [[async () => "tx", () => action.data], [async () => Promise.reject(new Error("no")), () => action.error]] as const) {
    answer = say;
    await as("A");
    await act(async () => action.dispatch());
    expect(seen()).toBeTruthy();
    await as(null); // a phone's browser loses the wallet for a moment
    await as("A");
    expect(seen()).toBeTruthy();
    await as("B");
    expect([seen(), action.isError, action.isSuccess]).toEqual([null, false, false]);
    await as("A");
    expect(seen()).toBeNull();
  }
});
it("an answer that comes after the switch isn't the new wallet's either", async () => {
  let land: (tx: string) => void = () => undefined;
  answer = () => new Promise((ok) => (land = ok));
  await as("A");
  await act(async () => action.dispatch());
  await as("B");
  await act(async () => land("tx"));
  expect([action.isRunning, action.data]).toEqual([false, null]);
});
