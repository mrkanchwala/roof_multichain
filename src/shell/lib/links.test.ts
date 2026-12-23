// Page addresses (B53): each page has its own path, old "#" links still land, home sections stay "#".
import { describe, expect, it } from "vitest";
import { PAGE_PATH, faqAnswerHref, homeSectionHref, isAppPath, movedFromHash, viewFromLocation } from "./links";

describe("viewFromLocation", () => {
  it("maps each page path, with or without a trailing slash", () => {
    expect(viewFromLocation("/faq")).toBe("faq");
    expect(viewFromLocation("/faq/")).toBe("faq");
    expect(viewFromLocation("/whitepaper")).toBe("whitepaper");
    expect(viewFromLocation("/protocols")).toBe("protocols");
    expect(viewFromLocation("/integrate")).toBe("integrate");
  });

  it("maps /liquidity", () => {
    expect(viewFromLocation("/liquidity")).toBe("liquidity");
  });

  it("maps /real-or-fake, and shows home while that page is off", () => {
    expect(viewFromLocation("/real-or-fake")).toBe("real_or_fake");
    expect(viewFromLocation("/real-or-fake", ["real_or_fake"])).toBe("main");
  });

  it("shows home for the root, home sections and unknown paths", () => {
    expect(viewFromLocation("/")).toBe("main");
    expect(viewFromLocation("/nope")).toBe("main");
  });
});

describe("movedFromHash (old links)", () => {
  it("sends each old page hash to its path", () => {
    expect(movedFromHash("#faq")).toEqual({ path: "/faq", hash: "" });
    expect(movedFromHash("#how-it-works")).toEqual({ path: "/faq", hash: "" });
    expect(movedFromHash("#whitepaper")).toEqual({ path: "/whitepaper", hash: "" });
    expect(movedFromHash("#protocols")).toEqual({ path: "/protocols", hash: "" });
    expect(movedFromHash("#integrate")).toEqual({ path: "/integrate", hash: "" });
    expect(movedFromHash("#liquidity")).toEqual({ path: "/liquidity", hash: "" });
  });

  it("keeps the answer of an old FAQ answer link", () => {
    expect(movedFromHash("#faq/which-wallet")).toEqual({ path: "/faq", hash: "#which-wallet" });
  });

  it("keeps the settings of an old shared Liquidity link", () => {
    expect(movedFromHash("#liquidity/abc")).toEqual({ path: "/liquidity", hash: "#abc" });
  });

  it("opens the scanner on its new page", () => {
    expect(movedFromHash("#scan")).toEqual({ path: "/real-or-fake", hash: "#scan" });
  });

  it("leaves home sections alone", () => {
    for (const h of ["", "#about", "#partners"]) expect(movedFromHash(h)).toBeNull();
  });
});

describe("hrefs", () => {
  it("links answers and home sections from any page", () => {
    expect(faqAnswerHref("add-covered")).toBe("/faq#add-covered");
    expect(homeSectionHref("about")).toBe("/#about");
  });

  it("knows which paths the app draws itself", () => {
    for (const p of ["/", ...Object.values(PAGE_PATH)]) expect(isAppPath(p)).toBe(true);
    for (const p of ["/survey/", "/claim", "/logo.png"]) expect(isAppPath(p)).toBe(false);
  });
});
