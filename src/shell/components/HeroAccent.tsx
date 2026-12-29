import { SITE } from "../lib/site";

/** The red half of the headline, with our name in white (founder 29 Dec). "ROOF pays…" starts its own line when the
    whole headline doesn't fit on one. */
export function HeroAccent() {
  const { accent } = SITE.hero;
  const { name } = SITE.site;
  const at = accent.indexOf(name);
  if (at < 0) return accent;
  return (
    <>
      {accent.slice(0, at)}
      <span className="hero-pays">
        <span className="hero-name">{name}</span>
        {accent.slice(at + name.length)}
      </span>
    </>
  );
}
