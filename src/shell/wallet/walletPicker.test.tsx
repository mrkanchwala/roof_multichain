// @vitest-environment happy-dom
// The one wallet button: connect, change, disconnect (28 Dec).
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openWalletList } from "./openList";
import { WalletPicker } from "./WalletPicker";

const OLD = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
let root: Root;
const connect = vi.fn(async () => OLD);
const disconnect = vi.fn();
const page = () => document.body.textContent ?? "";
const press = (label: string) => act(async () => [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes(label)).at(-1)!.click());
const show = (connected: { kind: "solana"; address: string } | null) => act(async () => root.render(
  <WalletPicker chains={[{ kind: "solana", name: "Solana", net: "Devnet", icon: null }, { kind: "evm", name: "Ethereum", net: "Sepolia", icon: null }]}
    wallets={() => [{ id: "p", name: "Phantom" }]} connecting={false} connect={connect} connected={connected} disconnect={disconnect}
    friendly={(e) => ({ message: String(e) })} />));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = "<div></div>";
  root = createRoot(document.body.firstElementChild as HTMLElement);
  connect.mockClear();
  disconnect.mockClear();
});
afterEach(() => act(async () => root.unmount()));

it("one press on the address opens a menu and never disconnects", async () => {
  await show({ kind: "solana", address: OLD });
  await press("7xKX");
  expect(page()).toContain("Change wallet");
  expect(disconnect).not.toHaveBeenCalled();
  await press("Disconnect");
  expect(disconnect).toHaveBeenCalledTimes(1);
});

it("Change wallet says when the wallet app gave the same address again", async () => {
  await show({ kind: "solana", address: OLD });
  await press("7xKX");
  await press("Change wallet");
  await press("Solana");
  await press("Phantom");
  expect(page()).toContain("Still the same address");
});

it("a list opened for one address tells the box that asked, and says nothing itself", async () => {
  await show({ kind: "solana", address: OLD });
  const heard = vi.fn();
  await act(async () => openWalletList({ kind: "solana", only: "NEW", heard }));
  await press("Phantom");
  expect(connect).toHaveBeenCalledWith("solana", "p", "NEW");
  expect(heard.mock.calls.map(([h]) => h)).toEqual([{ type: "asked" }, { type: "got", address: OLD }]);
  expect(page()).not.toContain("Still the same address");
});
