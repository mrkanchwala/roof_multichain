import type { ReactNode } from "react";

/** The heading every quick stake screen shares with the Stake box's own step 1. */
export function StepOne({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="step-h"><span className="step-n">1</span>{title}{children}</div>;
}
