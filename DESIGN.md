# Space This Week — design baseline

**Status: draft for Frank's approval.** The repository has no `DESIGN.md` on `main` (`e4420a6`) or on the other existing branch, `dependabot/npm_and_yarn/minimatch-11.0.31`. Derived from `src/web/styles/` and the current pages, and compared with the public HTML, CSS and API of https://spacethisweek.live. Source of truth for values: `src/web/styles/tokens.css`.

## Principles

- Calm, plain-English presentation. Numbers have a unit, a familiar comparison and a source. Avoid alarmist wording.
- The "cosmos" palette (recorded in the tokens as the owner's choice on 2026-12-13): light text on deep space with a faint violet, teal and magenta nebula.
- Only two UI colors carry meaning: cyan for selection and coral for hazard. Other colors are decoration or depict the actual object.
- The 3D view is never the only way to access information; lists and 2D views provide alternatives.

## Colors and tokens

Components reference tokens with `var()`. The token file allows only a few literals elsewhere: the 960px and 480px media breakpoints, the backdrop-blur support test, the 1px visually-hidden box, and theme-color meta tags (`#000000`, matching the background).

**Interface colors and backgrounds:** `--color-bg` = `#000`; `--color-ink` = `#f2f4f8`; `--color-ink-2` = `#7c8494`; `--color-select` = `#7ce8ff`; `--color-hazard` = `#ff5a4e`; `--color-on-ink` = `#000`; `--mask-opaque` = `#000`; `--color-label` = `#b9aaff`; `--color-label-alt` = `#9fe3ff`; `--color-well` = `#070a11`; `--plate` = `rgba(0, 0, 0, 0.62)`; `--nebula-violet` = `rgba(118, 72, 255, 0.2)`; `--nebula-teal` = `rgba(0, 168, 200, 0.13)`; `--nebula-magenta` = `rgba(255, 84, 170, 0.07)`; `--nebula-haze` = `rgba(255, 255, 255, 0.025)`; `--headline-light` = `linear-gradient(100deg, #ffffff 0%, #eef0ff 45%, #d9ceff 75%, #b8ecff 100%)`.

**Glass, tints and glows:** `--glass-fill` = `rgba(16, 14, 32, 0.6)`; `--glass-fill-opaque` = `rgba(16, 14, 32, 0.95)`; `--glass-blur` = `20px`; `--glass-border` = `rgba(255, 255, 255, 0.08)`; `--glass-edge` = `linear-gradient( 135deg, rgba(185, 160, 255, 0.42), rgba(120, 228, 255, 0.14) 40%, rgba(255, 255, 255, 0.04) 70%, rgba(255, 120, 200, 0.26) )`; `--glass-glow` = `0 0 60px rgba(120, 80, 255, 0.1)`; `--glass-sheen` = `inset 0 1px 0 rgba(255, 255, 255, 0.06)`; `--glass-radius` = `18px`; `--hairline` = `rgba(255, 255, 255, 0.08)`; `--glow-play` = `0 0 24px rgba(160, 140, 255, 0.55)`; `--glow-current` = `0 0 12px rgba(170, 150, 255, 0.9)`; `--fill-hover` = `rgba(242, 244, 248, 0.06)`; `--fill-active` = `rgba(242, 244, 248, 0.1)`; `--fill-select` = `rgba(124, 232, 255, 0.1)`; `--line-select` = `rgba(124, 232, 255, 0.45)`; `--fill-hazard` = `rgba(255, 90, 78, 0.12)`; `--line-hazard` = `rgba(255, 90, 78, 0.45)`; `--scrim` = `rgba(0, 0, 0, 0.55)`.

**Scene colors and opacity:** `--scene-ocean` = `#0b2142`; `--scene-land` = `#3d5843`; `--scene-coast` = `#6e8f7a`; `--scene-moon` = `#9aa1ae`; `--scene-atmosphere` = `#6fb6ff`; `--scene-night-tint` = `#4d6fd0`; `--scene-twilight` = `#ff9a5c`; `--scene-twilight-strength` = `0.07`; `--scene-rim-strength` = `0.9`; `--scene-sun` = `#fff2cf`; `--scene-sun-glow` = `#ffb24a`; `--scene-plasma` = `#ffc77a`; `--scene-earth-dot` = `#7fb6ff`; `--scene-aurora` = `#6dffb1`; `--scene-star-hot` = `#a9c4ff`; `--scene-star-white` = `#f4f6ff`; `--scene-star-warm` = `#ffe7b8`; `--scene-star-cool` = `#ffbd8a`; `--scene-sky-opacity` = `0.34`; `--scene-ring-opacity` = `0.34`; `--scene-path-opacity` = `0.2`; `--scene-star-opacity` = `0.85`; `--scene-atmosphere-opacity` = `0.4`; `--scene-globe-night` = `0.5`; `--scene-globe-day` = `1.2`; `--scene-globe-glow-opacity` = `0.32`; `--scene-track-opacity` = `0.5`; `--scene-sun-glow-opacity` = `0.5`; `--scene-shell-opacity` = `0.85`; `--scene-shell-dim-opacity` = `0.6`; `--scene-aurora-opacity` = `0.8`; `--scene-aurora-day` = `0.3`; `--scene-aurora-line-opacity` = `0.8`; `--scene-frame-opacity` = `0.5`; `--scene-orbit-opacity` = `0.95`; `--scene-orbit-past-opacity` = `0.4`; `--scene-footprint-opacity` = `0.55`; `--flat-night-opacity` = `0.55`.

## Typography

Self-hosted variable Geist and Geist Mono (`@fontsource-variable`). Body text is `--text-md`, weight 400, line height 1.5. Headings use weight 500, tracking −0.035em, line height 1.12 and balanced wrapping. `h1` uses the starlight gradient clipped to the text. Eyebrows are uppercase Geist Mono, `--text-xs`, tracking 0.08em, violet (light blue on home cards). Numbers, dates, units, `time` and `output` use Geist Mono with tabular numerals.

**Typography tokens:** `--font-sans` = `'Geist Variable', system-ui, -apple-system, 'Segoe UI', sans-serif`; `--font-mono` = `'Geist Mono Variable', ui-monospace, 'SF Mono', Menlo, Consolas, monospace`; `--weight-light` = `300`; `--weight-body` = `400`; `--weight-heading` = `500`; `--tracking-heading` = `-0.035em`; `--tracking-label` = `0.08em`; `--tracking-mono` = `-0.01em`; `--underline-offset` = `0.2em`; `--leading-tight` = `1.12`; `--leading-snug` = `1.3`; `--leading-body` = `1.5`; `--text-figure` = `11px`; `--text-xs` = `0.6875rem`; `--text-sm` = `0.8125rem`; `--text-md` = `0.9375rem`; `--text-lg` = `1.125rem`; `--text-xl` = `1.375rem`; `--text-headline` = `clamp(1.375rem, 0.95rem + 1.9vw, 2.25rem)`; `--text-display` = `clamp(2rem, 1.2rem + 3.6vw, 3.5rem)`.

## Spacing and shape

The nebula is fixed while the page scrolls.

**Spacing tokens:** `--space-0` = `2px`; `--space-1` = `4px`; `--space-2` = `8px`; `--space-3` = `12px`; `--space-4` = `16px`; `--space-5` = `20px`; `--space-6` = `24px`; `--space-8` = `32px`; `--space-10` = `40px`.

**Layout, shape, motion, focus and stacking tokens:** `--panel-width` = `400px`; `--edge` = `16px`; `--scene-height-phone` = `64svh`; `--scene-text-share` = `46%`; `--scene-note-share` = `18%`; `--photo-top-share` = `34%`; `--timeline-height` = `56px`; `--timeline-max` = `720px`; `--hero-max` = `34rem`; `--tour-max` = `26rem`; `--home-intro-max` = `44rem`; `--home-max` = `64rem`; `--home-card-min` = `20rem`; `--home-headline-lines` = `5`; `--entry-row-size` = `3.75rem`; `--flat-max` = `34rem`; `--table-max` = `22rem`; `--place-input-min` = `10rem`; `--thumb-size` = `3.5rem`; `--entry-thumb-row-size` = `5rem`; `--strip-item` = `15rem`; `--media-max` = `72svh`; `--viewer-max` = `56rem`; `--tap` = `44px`; `--hairline-width` = `1px`; `--stroke-select` = `1.5px`; `--stroke-coast` = `0.5px`; `--stroke-icon` = `2px`; `--station-dot` = `10px`; `--station-halo` = `5px`; `--icon-size` = `0.875rem`; `--track-height` = `2px`; `--halo-sm` = `4px`; `--halo-md` = `8px`; `--halo-lg` = `12px`; `--radius-sm` = `8px`; `--radius-md` = `12px`; `--radius-pill` = `999px`; `--ease` = `cubic-bezier(0.2, 0.7, 0.2, 1)`; `--dur-fast` = `120ms`; `--dur` = `240ms`; `--focus-width` = `2px`; `--focus-offset` = `2px`; `--z-scene` = `0`; `--z-scene-note` = `1`; `--z-chrome` = `10`; `--z-timeline` = `20`; `--z-tour` = `30`; `--z-skip` = `100`.

## Layout and navigation

- Six separate pages: `/`, `/asteroids`, `/earth`, `/space-weather`, `/apod`, `/iss`. Each starts with a skip link and a masthead: site name linking home, then the **Sections** navigation (Asteroids, Earth, Space weather, Picture, ISS). The current link is brighter with a glow.
- Home: intro at the top over a fixed, non-interactive asteroid scene; auto-fitting grid of headline cards (minimum `20rem`, or full width if smaller), maximum width `64rem`, 12px gaps; credits footer below. Home side padding is 16px, and 24px from 960px.
- Feature pages, default/narrow: masthead, then a full-width scene of `64svh` with the headline over its top, sticky timeline, and panel below. Gap between these is 12px.
- Feature pages from 960px: the scene fills the window. Masthead and headline float at upper left, timeline and view switch at lower left, and a 400px independently scrolling panel is fixed to the right, 16px from the edges.
- Below 480px: the site name becomes a 32px planet mark in a 44px link; "Space weather" becomes "Weather". Navigation stays on one row and can scroll horizontally. Sort and filter controls take their own full-width row and become rounded boxes (12px radius).
- Without WebGL, with a failed 3D scene, or with `?no3d`, feature pages show a 2D fallback in normal document flow. There is no on-page 3D/2D toggle.
- Unknown addresses show "Nothing at this address" and a link back to the home page.

## Components

- **Glass panels** (`.glass`): translucent dark fill, 20px background blur, 18px radius, gradient edge and faint glow. Uses the more opaque fill when backdrop blur is unsupported.
- **Home cards:** each whole card links to a section and contains an eyebrow, headline, freshness and a cyan action line.
- **Buttons:** pill-shaped, minimum height 44px. Primary buttons are light with black text. Tour buttons have a minimum height of 40px.
- **Segmented controls:** native radio buttons inside a monospace pill; selected option has a lighter fill. Used for km/mi, asteroid sorting, Earth filters and view switches. Unavailable options are disabled and their accessible name explains why.
- **List rows:** full-width buttons, minimum height 44px, padding 12px 8px, separated by hairlines. Name and value on the first line, metadata below. Selected row: cyan tint and a 2px cyan inset bar.
- **Details:** title with a 44px close button, summary sentence, 2-column stat grid with 12px radius, and source line. Before selection, a prompt replaces the details.
- **Tags:** small pill labels; default, cyan-selected and coral-hazard variants.
- **Timeline:** glass pill with a light circular play button, slider, clock and Now/Latest button. Day labels thin out when they do not fit.
- **Scene annotations:** legends on dark plates, monospace scene labels, cyan ring around a selected asteroid.
- **Tour card:** glass card with caption, progress dots, Skip, Back and Next. Ends by changing the tour button to "Replay the tour".
- **Place picker:** pill text input with suggestions, **Use my location**, a note explaining where the location came from, and **Back to the guess**. Shared by Space weather and ISS.
- **Disclosures and credits:** expandable plain-language explainers with +/− indicators; footer lists data and image credits.

## States

- **Loading:** each page's initial HTML shows a sentence such as "Checking this week's flybys…". Home cards reserve five lines for headline text. Picture of the day hides its archive until data arrives. API requests time out after 8 seconds. Earth photos hide the image while the first frame loads.
- **Freshness:** always shows "Data as of …" when data exists. Stale data and saved device copies become a rounded glass notice with brighter text, naming the reason and retaining the original time.
- **No selection:** Asteroids shows "Pick an asteroid"; Earth shows "Pick an event".
- **Empty / error:** with no data and no saved copy, the headline says the relevant data "has not arrived yet." followed by a note to check back shortly; scene, timeline and panel are hidden. Home cards show individual messages and remain links. Space weather can show one of its two data sources when the other is missing.
- **Image errors:** failed Earth photo: "This photo could not be loaded just now. Try another frame." Failed picture of the day: message and link to NASA, while the explanation remains.
- **2D fallback:** the feature page substitutes its flat view; its content remains available through the list or panel.
- JavaScript disabled: a noscript message says the page needs JavaScript.
- TODO: no dedicated retry-button pattern or skeleton/spinner component was found; confirm whether new screens should keep these text-only states.

## Dark Mode

Always dark: `color-scheme: dark`, black background. No light theme, `prefers-color-scheme` rule or theme switch was found, so the appearance is the same regardless of the system setting.
- **More contrast:** glass becomes `rgba(16, 14, 32, 0.95)`, secondary text becomes `#aab1bf`, borders become `rgba(255, 255, 255, 0.3)`, the nebula is hidden, and headings become solid text.
- **Forced colors:** nebula hidden; heading uses `CanvasText`.
- **Reduced motion:** CSS duration tokens become 0ms; scenes and tours also respond to the reduced-motion preference.

## Accessibility and large text

- Skip links appear on focus. Keyboard focus uses a 2px cyan outline offset by 2px. Scenes have text descriptions; focused 3D scenes support arrow keys and plus/minus zoom.
- Buttons and place inputs are at least 44px high. Segmented options are smaller: minimum 32px high (40px in the view switch). Timeline Now button minimum is 24px.
- Text sizes are mostly in rem and scale with browser text settings; SVG figure text is fixed at 11px. The viewport meta tag does not restrict user zoom.
- No separate large-text mode exists. At higher browser zoom, the layout follows the width breakpoints above.
- Secondary text `#7c8494` calculates to about 5.6:1 on pure black. A comment in `panel.css` notes that it is just under 4.5:1 on the selection tint, so selected-row metadata switches to the primary text color.
- TODO: verify rendered pages at 200% zoom, on screen readers, and with increased text size.

## Per-screen notes

- **Home:** five headline cards over the ambient asteroid scene. Without WebGL the backdrop is omitted and the cards remain.
- **Asteroids:** Earth-centered 3D scene with log-scale distance rings (1, 10, 100 Moon distances), timeline for the next seven days, and a list sorted by Time, Distance, Size or Speed. Details include a to-scale size drawing. Address `?id=` identifies the selected asteroid. 2D: flat distance chart in SVG.
- **Earth:** **Live globe** / **Latest photo** switch. Event symbols: ring (storm), triangle (volcano), diamond (iceberg), square (fire), repeated in the list and legend. Photo starts below the headline; selecting an event returns to the globe. 2D: flat map; photos still work there. Footer states the page is not a warning service.
- **Space weather:** **Sun to Earth** / **Aurora tonight** switch, aurora answer, place picker, Kp chart and eruption list. Kp forecast bars are outlines so the distinction does not rely on color. The visitor's place is a ring with a center dot. 2D: Sun-to-Earth diagram and aurora world map.
- **ISS:** live globe; station is a bright dot in sunlight and hollow in Earth's shadow. Its timeline spans three hours back to 24 hours ahead. Panel shows current location and sightings for the chosen place. Later passes outside the timeline are non-interactive rows. 2D: flat world map.
- **Picture of the day:** 3D gallery of the newest seven, Day timeline, **See the whole week**, and **The last 30 days** list with 3.5rem thumbnails. Panel images share a fixed box; a native dialog shows the full-size view (maximum `56rem`) over a scrim. Videos load only after **Play video**. 2D: horizontally scrolling row of `15rem`-wide pictures (`--strip-item`).

## Approval

- TODO: Frank to approve or correct this draft before it is treated as the binding design standard.
