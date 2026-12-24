import { LinkedInIcon, TelegramIcon, XIcon } from "./Icons";
import { BRAND_PATH, LINKS, PAGE_PATH, homeSectionHref } from "../lib/links";

const EXT = { target: "_blank", rel: "noopener noreferrer" } as const;

export function SiteFooter() {
  return (
    <footer>
      <div className="wrap">
        <div className="footer-brand">
          <p>
            <img src="/logo.png" alt="" style={{ height: 16, verticalAlign: -3, marginRight: 6 }} />
            Built by ROOF: fixed rules, automatic payouts, no vote.
          </p>
          <div className="social">
            <a href={LINKS.x} aria-label="ROOF on X" title="X" {...EXT}>
              <XIcon />
            </a>
            <a href={LINKS.telegram} aria-label="ROOF on Telegram" title="Telegram" {...EXT}>
              <TelegramIcon />
            </a>
            <a href={LINKS.linkedin} aria-label="ROOF on LinkedIn" title="LinkedIn" {...EXT}>
              <LinkedInIcon />
            </a>
          </div>
        </div>
        <div className="footer-cols">
          <div>
            <h4>Learn</h4>
            <a href={PAGE_PATH.faq}>FAQ</a>
            <a href={PAGE_PATH.whitepaper}>Whitepaper</a>
            <a href={homeSectionHref("about")}>About</a>
          </div>
          <div>
            <h4>ROOF</h4>
            <a href={PAGE_PATH.protocols}>For protocols</a>
            <a href={PAGE_PATH.integrate}>Integrate ROOF</a>
            <a href={BRAND_PATH}>Brand</a>
            <a href={LINKS.site} {...EXT}>
              roof.money
            </a>
            <a href={LINKS.github} {...EXT}>
              GitHub
            </a>
          </div>
          <div>
            <h4>Community</h4>
            <a href={LINKS.x} {...EXT}>
              X
            </a>
            <a href={LINKS.telegram} {...EXT}>
              Telegram
            </a>
            <a href={LINKS.linkedin} {...EXT}>
              LinkedIn
            </a>
            <a href={LINKS.feedback} {...EXT}>
              Feedback
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
