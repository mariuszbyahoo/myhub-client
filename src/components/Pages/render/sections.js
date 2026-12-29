// React mirrors of the Razor section partials (~/Marketing/Sections/_*.cshtml) for the IN-APP CSR render
// path. Each takes { section } — one entry from the /pages/{slug}/doc `sections` array — whose fields are
// camelCase and whose enums are STRING names (the shared SectionJson wire contract). Markup/structure
// mirror the SSR partials; the VideoShowcase type lives in its own file (it reuses the hls.js PromoPlayer).
import CtaButton, { CtaLink } from "./CtaButton";
import { useBranding } from "../../../branding/BrandingProvider";
import { isImageSrc, isUnsafe, resolveLink } from "../../../linkRules";
import DocLink from "./DocLink";
import { Inline, Prose } from "./prose";

/** url('…') for an http(s) URL or a path on this site, else null. Characters that could end the CSS string
 * are refused rather than escaped. */
export function cssImage(url) {
  if (typeof url !== "string" || /['"()\\\s]/.test(url)) return null;
  return /^https?:\/\//i.test(url) || /^\/(?!\/)/.test(url) ? `url('${url}')` : null;
}

// The hero follows the instance's HERO layout variant (branding layout, KAN-125) — the landing hero is
// the About page's hero section, rendered here. Full is today's centred block (background image,
// heading, subheading, CTA). Compact is a one-row banner: heading and CTA side by side, no background
// image and no subheading. None renders no hero at all. An unknown variant was already normalised to Full.
export function HeroSection({ section }) {
  const { branding } = useBranding();
  const { hero } = branding.layout;
  // A sales letter's opening is text, whatever the instance does with its picture heroes.
  if (section.variant === "letter") {
    return (
      <section className="pt-hero pt-hero-letter">
        <div className="pt-wrap"><HeroText section={section} letter /></div>
      </section>
    );
  }
  if (hero === "None") return null;
  if (hero === "Compact") {
    return (
      <section className="pt-hero-compact">
        <div className="pt-wrap pt-hero-bar">
          <h1>{section.heading}</h1>
          {section.cta && <CtaButton cta={section.cta} />}
        </div>
      </section>
    );
  }

  // The page's own picture wins; otherwise the instance's hero (branding), with its phone crop if it has one.
  const own = cssImage(section.backgroundImageKey);
  const bg = own || cssImage(branding.heroImageUrl);
  const mobile = own ? null : cssImage(branding.heroImageMobileUrl);
  const hasBg = Boolean(bg);
  const overlay = own && section.overlayStrength != null;
  const style = hasBg
    ? {
      "--pt-hero-img": bg,
      ...(mobile ? { "--pt-hero-img-mobile": mobile } : {}),
      ...(overlay ? { "--pt-hero-strength": `${Math.min(100, Math.max(0, Number(section.overlayStrength) || 0))}%` } : {}),
    }
    : undefined;
  return (
    <section className={`pt-hero${hasBg ? " pt-hero-bg" : ""}${hasBg && !own ? " pt-hero-brand" : ""}${overlay ? " pt-hero-overlay" : ""}`} style={style}>
      <div className="pt-wrap"><HeroText section={section} /></div>
    </section>
  );
}

function HeroText({ section, letter }) {
  const two = Boolean(section.titleSecondLine);
  // No title style = the rule from before the option existed: a second line means an outlined first line.
  const outline = section.titleStyle ? section.titleStyle === "outline" : two;
  const media = cssImage(section.media?.imageUrl) && isImageSrc(section.media.imageUrl) ? section.media : null;
  return (
    <>
      {section.eyebrow && <p className="pt-eyebrow">{section.eyebrow}</p>}
      {section.badge && <p className="pt-badge">{section.badge}</p>}
      {two ? (
        <h1 className="pt-title-two"><span className={outline ? "pt-title-outline" : undefined}>{section.heading}</span> <span>{section.titleSecondLine}</span></h1>
      ) : <h1 className={outline ? "pt-title-outline" : undefined}>{section.heading}</h1>}
      {/* The subtitle is body text, a letter's too: it is never a second headline. */}
      {section.subheading && <p className={`pt-sub${letter ? " pt-bar" : ""}`}><Inline text={section.subheading} /></p>}
      {section.priceLabel && <p className="pt-hero-price">{section.priceLabel}</p>}
      {(section.cta || section.secondaryCta) && (
        <div className="pt-actions">
          {section.cta && <CtaButton cta={section.cta} />}
          {section.secondaryCta && <CtaLink cta={section.secondaryCta} />}
        </div>
      )}
      {media && <figure className="pt-hero-media"><img src={media.imageUrl} alt={media.alt || ""} loading="lazy" /></figure>}
    </>
  );
}

export function RichTextSection({ section }) {
  return (
    <section className="pt-section pt-richtext">
      <div className="pt-wrap">
        {section.heading && <h2>{section.heading}</h2>}
        <Prose text={section.body} />
      </div>
    </section>
  );
}

export function CtaBannerSection({ section }) {
  const variant = ["plain", "card"].includes(section.variant) ? section.variant : "band";
  return (
    <section className={`pt-section pt-cta pt-cta-${variant}${section.layout === "inline" ? " pt-cta-inline" : ""}`}>
      <div className="pt-wrap">
        <div className="pt-cta-box">
          <div className="pt-cta-text">
            {section.heading && <h2>{section.heading}</h2>}
            {section.subheading && <p className="pt-sub">{section.subheading}</p>}
          </div>
          <div className="pt-actions">
            <CtaButton cta={section.cta} />
            {section.secondaryCta && <CtaLink cta={section.secondaryCta} />}
          </div>
        </div>
      </div>
    </section>
  );
}

function FeatureBody({ item }) {
  return (
    <>
      {item.badge && <span className="pt-feature-badge" aria-hidden="true">{item.badge}</span>}
      {item.icon && <div className="pt-feature-icon">{item.icon}</div>}
      <h3>{item.title}</h3>
      {item.body && <p>{item.body}</p>}
      {item.note && <p className="pt-feature-note">{item.note}</p>}
    </>
  );
}

export function FeatureGridSection({ section }) {
  const items = section.items || [];
  return (
    <section className="pt-section pt-features">
      <div className="pt-wrap">
        {section.heading && <h2>{section.heading}</h2>}
        <div className="pt-feature-grid">
          {items.map((item, i) => {
            // A card with a link is one <a>: the whole card is the target.
            const link = item.link && item.link.label ? resolveLink(item.link.url) : null;
            return link ? (
              <DocLink className="pt-ui pt-feature pt-feature-link" link={link} key={i}>
                <FeatureBody item={item} />
                <span className="pt-feature-cta">{item.link.label} <span aria-hidden="true">→</span></span>
              </DocLink>
            ) : (
              <div className="pt-feature" key={i}><FeatureBody item={item} /></div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function PricingSection({ section }) {
  const tiers = section.tiers || [];
  return (
    <section className="pt-section pt-pricing">
      <div className="pt-wrap">
        {section.heading && <h2>{section.heading}</h2>}
        <div className="pt-tiers">
          {tiers.map((tier, i) => (
            <div className="pt-tier" key={i}>
              <h3>{tier.name}</h3>
              <div className="pt-price">
                {tier.price}
                {tier.period && <span className="pt-period"> / {tier.period}</span>}
              </div>
              {(tier.features || []).length > 0 && (
                <ul className="pt-tier-features">
                  {tier.features.map((f, j) => <li key={j}>{f}</li>)}
                </ul>
              )}
              {tier.cta && <CtaButton cta={tier.cta} />}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function TestimonialsSection({ section }) {
  const items = section.items || [];
  return (
    <section className="pt-section pt-testimonials">
      <div className="pt-wrap">
        {section.heading && <h2>{section.heading}</h2>}
        <div className="pt-quotes">
          {items.map((item, i) => (
            <figure className="pt-quote" key={i}>
              <blockquote>{item.quote}</blockquote>
              <figcaption>
                <span className="pt-quote-author">{item.author}</span>
                {item.role && <span className="pt-quote-role">{item.role}</span>}
                {item.meta && <span className="pt-quote-role">{item.meta}</span>}
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FaqSection({ section }) {
  const items = section.items || [];
  return (
    <section className="pt-section pt-faq">
      <div className="pt-wrap">
        {section.heading && <h2>{section.heading}</h2>}
        <div className="pt-faq-list">
          {items.map((item, i) => (
            <details className="pt-faq-item" key={i}>
              <summary>{item.question}</summary>
              <div className="pt-faq-answer"><p>{item.answer}</p></div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

// Older documents may hold any address here; only one the browser would run is refused.
const plainHref = (url) => (isUnsafe(url) ? "#" : url);

export function FooterSection({ section }) {
  const columns = section.columns || [];
  return (
    <section className="pt-section pt-footer-section">
      <div className="pt-wrap">
        <div className="pt-footer-cols">
          {columns.map((col, i) => (
            <div className="pt-footer-col" key={i}>
              {col.title && <h4>{col.title}</h4>}
              <ul>
                {(col.links || []).map((link, j) => (
                  <li key={j}><a href={plainHref(link.url)}>{link.label}</a></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {section.copyright && <p className="pt-footer-copy">{section.copyright}</p>}
      </div>
    </section>
  );
}

export function LogoStripSection({ section }) {
  const logos = section.logos || [];
  return (
    <section className="pt-section pt-logostrip">
      <div className="pt-wrap">
        {section.heading && <h2>{section.heading}</h2>}
        <div className="pt-logos">
          {logos.map((logo, i) =>
            logo.url && !isUnsafe(logo.url) ? (
              <a href={logo.url} target="_blank" rel="noopener noreferrer" key={i}>
                <img className="pt-logo" src={logo.imageUrl} alt={logo.alt || ""} loading="lazy" />
              </a>
            ) : (
              <img className="pt-logo" src={logo.imageUrl} alt={logo.alt || ""} loading="lazy" key={i} />
            )
          )}
        </div>
      </div>
    </section>
  );
}

export function GallerySection({ section }) {
  const images = section.images || [];
  return (
    <section className="pt-section pt-gallery">
      <div className="pt-wrap">
        {section.heading && <h2>{section.heading}</h2>}
        <div className="pt-gallery-grid">
          {images.map((image, i) => (
            <figure className="pt-gallery-item" key={i}>
              <img src={image.imageUrl} alt={image.caption || ""} loading="lazy" />
              {image.caption && <figcaption>{image.caption}</figcaption>}
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

// Embed: an external, self-contained page in a sandboxed iframe (e.g. an interactive demo). The backend
// only accepts allowlisted https URLs when the draft is saved; the renderer additionally refuses anything
// that is not https (defence in depth — a non-https value renders a notice, never an iframe).
// The embedded origin is never ours, so allow-scripts + allow-same-origin only gives the page its OWN
// origin (module workers, fetch of its own files); it cannot touch this document.
export const EMBED_MIN_HEIGHT = 300;
export const EMBED_MAX_HEIGHT = 2000;
export const EMBED_DEFAULT_HEIGHT = 900;

export function EmbedSection({ section }) {
  let safe = null;
  try {
    const u = new URL(section.url || "");
    if (u.protocol === "https:" && !u.username && !u.password) safe = u.href;
  } catch {
    safe = null;
  }
  const height = Math.min(EMBED_MAX_HEIGHT, Math.max(EMBED_MIN_HEIGHT, Number(section.height) || EMBED_DEFAULT_HEIGHT));
  return (
    <section className="pt-section pt-embed">
      <div className="pt-wrap pt-embed-wrap">
        {section.heading && <h2>{section.heading}</h2>}
        {safe ? (
          <figure className="pt-embed-figure">
            <iframe
              className="pt-embed-frame"
              src={safe}
              title={section.title || "Embedded content"}
              height={height}
              loading="lazy"
              referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin"
              allow="fullscreen"
            />
            {section.caption && <figcaption>{section.caption}</figcaption>}
          </figure>
        ) : (
          <p className="pt-embed-invalid">This embed has no valid https URL.</p>
        )}
      </div>
    </section>
  );
}

// Tiles: cards that link to another site (new tab) or to a page here. Nothing is sold here; priceLabel is text only.
export function TilesSection({ section }) {
  const items = section.items || [];
  return (
    <section className="pt-section pt-tiles">
      <div className="pt-wrap">
        {section.heading && <h2>{section.heading}</h2>}
        <div className="pt-tiles-grid">
          {items.map((tile, i) => {
            const link = resolveLink(tile.url);
            return (
              <div className="pt-tile" key={i}>
                {isImageSrc(tile.imageUrl) && <img src={tile.imageUrl} alt="" loading="lazy" />}
                <h3>{tile.title}</h3>
                {tile.priceLabel && <p className="pt-tile-price">{tile.priceLabel}</p>}
                {link && tile.ctaLabel && <DocLink className="pt-btn" link={link}>{tile.ctaLabel}</DocLink>}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
