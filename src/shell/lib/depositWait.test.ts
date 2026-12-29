import { expect, it } from "vitest";
import { T } from "../quickstake/hq";
import { depositWait } from "./depositWait";

it("names Circle only while it is Circle we wait for", () => {
  const says = (attested: boolean, delayed: boolean) => depositWait({ status: "pending", attested, delayed });
  expect([says(false, false), says(true, false), says(true, true), depositWait(null)])
    .toEqual([T.bridge.circle, T.bridge.crossed, T.bridge.delayed, T.bridge.unknown]);
});
