import { preload } from "react-dom";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { Cta, Mask } from "./ui";
import { PROGRAMMES, programmeHref } from "./programme-data";
import { SEAL } from "./Pharmacy";
import HeroVideo from "./HeroVideo";
import s from "./Hero.module.css";

/** the four programmes as one even index: name over status, equal cells, hairline rules. Rendered twice,
    one per breakpoint (display: none keeps a single copy in the accessibility tree): under the actions on
    laptops and tablets, under the photo on phones so the photo and its seal reach the first screen. */
function index(cls: string, delay: string) {
  return (
    <nav aria-label="Programmes" className={cls} suppressHydrationWarning data-reveal="rise" style={{ "--d": delay } as React.CSSProperties}>
      <ul className={s.progs}>
        {PROGRAMMES.map((p) => (
          <li key={p.key}>
            <a href={programmeHref(p)}>
              <span className={s.progName}>{p.short}</span>
              <span className={s.progState} data-live={p.live || undefined}>
                {p.live ? "Open now" : "Coming soon"}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function Hero() {
  // the film's first frame is the largest thing on the first screen: fetch it with the page, not after the CSS
  preload("/img/hero-v4-poster.jpg", { as: "image", fetchPriority: "high" });
  return (
    <section id="top" className={s.hero} aria-labelledby="hero-title">
      <div className={s.panel}>
        <div className={s.copy}>
          <Mask
            as="h1"
            id="hero-title"
            className={`display ${s.title}`}
            lines={["Doctor-led care", "for weight and", "blood sugar."]}
            soft={2}
            delay={150}
            join={false}
          />
          <p className={s.lede} suppressHydrationWarning data-reveal="rise" style={{ "--d": "520ms" } as React.CSSProperties}>
            A medical programme for obesity and type&nbsp;2 diabetes, with its own licensed pharmacy.
          </p>
          <div className={s.actions} suppressHydrationWarning data-reveal="rise" style={{ "--d": "640ms" } as React.CSSProperties}>
            <Cta variant="light" />
            <a href="#check" className="btn btn--ghost">
              See what you could lose
            </a>
          </div>
          {/* what the button costs: nothing yet (Elevate Now's "free assessment" ends at a paywall; ours says
              exactly where the first fee comes) */}
          <p className={s.assure} suppressHydrationWarning data-reveal="rise" style={{ "--d": "700ms" } as React.CSSProperties}>
            Starts with a free two-minute check. Every fee is shown before you pay.
          </p>
          {index(s.indexTop, "760ms")}
        </div>
      </div>
      {/* no reveal cover on the film: it is there and moving from the first frame (Arhaan, 21 Nov 2026: "too slow") */}
      <figure className={s.media}>
        {/* everyday moments, how lightness feels, never a body (HeroVideo) */}
        <HeroVideo className={s.video} />
        {/* the authenticity promise, as the label on the pack: every medicine traceable to its source */}
        <a href="#pharmacy" className={s.seal} suppressHydrationWarning data-reveal="rise" style={{ "--d": "1400ms" } as React.CSSProperties}>
          <span className={s.sealWell} aria-hidden="true">
            {/* the pack's own seal code, small: the same sticker the pharmacy section shows being scanned */}
            <svg viewBox="-1.5 -1.5 24 24" shapeRendering="crispEdges">
              <path d={SEAL} />
            </svg>
          </span>
          <span className={s.sealText}>
            <span className={s.sealK}>Every pack sealed and traceable</span>
            <span className={s.sealV}>Scan it to check batch and source</span>
          </span>
          <ArrowRight size={15} className={s.sealGo} aria-hidden="true" />
        </a>
      </figure>
      {index(s.indexBelow, "300ms")}
    </section>
  );
}
