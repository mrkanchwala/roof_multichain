// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { useLeaveWarning } from "./leaveWarning";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const Box = ({ on }: { on: boolean }) => { useLeaveWarning(on); return null; };
const asks = () => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
const pointer = (fine: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: fine }));
afterEach(() => vi.unstubAllGlobals());

it("asks before leaving only while the wallet isn't saved, and never on a phone", async () => {
  const root = createRoot(document.createElement("div"));
  pointer(true);
  await act(async () => root.render(<Box on />));
  expect(asks()).toBe(true);
  await act(async () => root.render(<Box on={false} />));
  expect(asks()).toBe(false);
  pointer(false);
  await act(async () => root.render(<Box on />));
  expect(asks()).toBe(false);
  await act(async () => root.unmount());
});
