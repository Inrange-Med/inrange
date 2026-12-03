# Brand kit v2 audit (3 Dec 2026)

Where the repo broke `brand/inrange-brand-kit-v2.pdf`, and what this change did about each.
Page numbers refer to the kit.

## Fixed in this change

| Kit rule | What the repo did | Now |
|---|---|---|
| p.3 sage `#E1E7E3` is the background, white for cards | porcelain `#F4F4F2` page | `--bg` is sage everywhere (site and app), cards white |
| p.3 one token set | two copies of every token (`globals.css` and `appTheme.css`), already drifting (`--alert` differed) | one source, `brand/tokens.json`, generated to `src/styles/tokens.css` and `src/lib/brand/tokens.ts`; `npm run check:tokens` |
| p.3 green `#3DD17F`, about 3% | light green `#C3ECB2`, glacier gradients on buttons, a green glow behind the hero | `--signal` is the kit green; buttons flat; glow removed |
| p.3 status colours for reports only | blue, green, amber and coral "data colours" on process charts | process charts in ink and green; status colours only on the BMI scale |
| p.4 Pretendard for everything, Jost only in the logo | Jost everywhere, loaded from Google Fonts | Pretendard 1.3.9, Latin + rupee subset (60 KB), self-hosted as "Inrange Text" (OFL); Jost no longer loaded |
| p.4 headlines bold, lowercase, -4.5%, two-tone | Medium 500, sentence case, a dark-teal second phrase | `.display`/`.h2`/`.h3` on kit sizes (70/48/21); section headlines lowercase; second phrase in soft grey |
| p.4 labels bold caps +13% | none | `.label` |
| p.2 logo: a normal i, green plus, ink or white word | dot drawn separately and animated rising out of the i; plus in ink | kit geometry from `inrange_wordmark_ink.svg`; plus always green; the sting no longer moves the dot; one `Wordmark` component (site re-exports it) |
| p.2 never under 72 px wide | 120 px floor | 72 px floor enforced in the component |
| p.2 i+ monogram for app icon and favicon | an ink dot on white | `icon.svg`, `favicon.ico` (black tile), `apple-icon.png` (sage) |
| p.5 numbered chapter pills | tinted plate with a tick glyph, "never a number" | `.tag` is the black pill with a white numbered circle, counted per page by CSS |
| p.5 white cards, radius 22 to 28, almost no shadow | 16 to 20 px, heavier shadows on the sign-in plate | `--r-surface` 22 (phones) / 28 (laptops); sign-in plate flat |
| p.6 main button: green pill, dark green lowercase text | dark pill with a green arrow well; glacier white on dark | `.btn` and `.btn--signal` are the kit button; nav CTA too |
| p.5 ink as dark cards, page mostly sage | full-bleed carbon bands (hero, companion, life at home, maintenance, footer, inner page heads, free check head, 404, sign-in) | hero, inner heads, free check head, 404 and both sign-in plates are light; the remaining dark sections are inset rounded ink cards (`.inkcard`) |
| p.5 no gradients | fluted glass, washes and grain on the sign-in page | removed from the hero and sign-in page |
| p.6 share images | Jost wordmark on ink | `scripts/og-image.mjs`: sage, kit wordmark, "see what's in range. and what isn't." |

## Kept on purpose (decide with the client)

- **The floating nav, menu sheet and booking bar stay ink pills.** The kit itself uses black pills (chapter pills, the sign-off); they are a small share of the page.
- **The contour lines (`ContourField`) stay inside the ink cards** (Companion, Maintenance, Footer, the patient Resources card, the doctor's next-patient card). They are faint and only on ink. If the client reads them as decoration, deleting them is a one-line change per card.
- **The hero film's dark foot** (a fall-off under the pharmacy seal) is there for legibility, not decoration.
- **Question headings on programme and guide pages** ("What counts as obesity in India?") keep sentence case: they carry acronyms and proper nouns, and they match what people search.
- **Signed-in screen titles** ("Your care", "Hi Priya") keep sentence case, because they carry names.

## Conflicts with our legal rules (not applied; counsel and the client to decide)

1. **p.7 "Never name a medicine or brand. Say 'GLP-1 based medication'."** Our public-site rule bans "GLP-1" under the DMR Act and the CDSCO 2026 action (CLAUDE.md, Compliance). Inside the signed-in app, medicines are named by design (Arhaan, 2 Oct 2026), because a patient must know what they were prescribed. Neither change was made.
2. **p.7 "Every sample gets 'illustrative'."** Sample data on the site is already labelled ("An example schedule. Your doctor sets the exact rhythm."). Separately, Arhaan removed the "AI illustration" labels from photos on 16 Oct 2026 and owns that decision; the kit's rule is about sample data, not photos, so nothing was changed.
3. **p.6 "an 'in range' tag where the line lands" on charts.** Outcome trajectories are barred on the public site (no implied outcomes). Only process charts exist there; none was changed to show an outcome line.
4. **p.2 "In sentences, 'In Range' or 'inrange'."** The site writes "inrange" only, which the kit allows. Unchanged.

## Not covered by the kit (left as they are)

- The video consultation room keeps its dark UI (video calls read best on dark).
- Staff panels (doctor, admin, coach, sales) take the new tokens automatically; they were not individually reviewed.
- The kit names "the Range Assessment brochure, the Range Report and the sales pitch" as reference layouts. We do not have them; ask inrange for the files.
