import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BackForm } from "./BackParts";

const form = (amount: string, has: bigint | null) => renderToStaticMarkup(
  <BackForm connected amount={amount} setAmount={() => {}} ready running={false} busyLabel="" onBack={() => {}} status={null} bridged={false} has={has} />);

it("more than the wallet holds: the button is off and says why", () => {
  expect(form("5", 4_500_000n)).toMatch(/disabled="".*Your wallet has 4\.5 USDC/s);
  for (const has of [5_000_000n, null]) expect(form("5", has)).not.toMatch(/disabled=""|Your wallet has/);
});
