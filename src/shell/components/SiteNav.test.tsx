// Top bar order (founder 23 Dec, B64); the three links that left it stay in the footer.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

const labels = (html: string) => [...html.matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1]);

describe("site navigation", () => {
  it("shows the five pages in order", () => {
    const nav = /<nav class="site-nav">(.*?)<\/nav>/.exec(renderToStaticMarkup(<SiteHeader wallet={null} view="main" />))![1];
    expect(labels(nav)).toEqual(["About", "Liquidity", "Real or fake?", "Protocols", "Partners"]);
  });

  it("keeps FAQ, Whitepaper and Feedback in the footer", () => {
    expect(labels(renderToStaticMarkup(<SiteFooter />))).toEqual(expect.arrayContaining(["FAQ", "Whitepaper", "Feedback"]));
  });
});
