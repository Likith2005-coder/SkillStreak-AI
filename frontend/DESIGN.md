# Design

Visual system for the SkillStreak AI frontend. Captured from the shipping code
(`app/globals.css`, `app/layout.tsx`, `tailwind.config.ts`). Colors are stored as HSL channel
triples consumed via `hsl(var(--token))`.

## Theme

"Midnight": premium dark with real spectacle. A near-black ground with depth, hairline panels
that catch a cursor spotlight, one electric volt accent that glows, and big, tight display type
with a serif accent. The bar is the best product sites (Linear, Vercel, Raycast): professional
first, then striking. A flat dark UI reads as dull; a childish, bubbly one reads as wrong (both
were tried and rejected).

The Ethical Hacking Arsenal keeps its own world: a green-phosphor terminal, scoped by a `dark`
class on its root (`HackerShell`), which applies the legacy `.dark` token block.

## Color

On dark every role colour is bright enough to be **text** on the ground *and* a **fill**.
Fills carry dark ink (`*-foreground`), never white.

| Role | Token | Means |
|---|---|---|
| `primary` | volt `84 100% 62%` | progress, continue, correct, the main CTA |
| `secondary` | electric blue `224 100% 70%` | links, selection, info |
| `energy` | ember `24 100% 62%` | the streak (flame) |
| `xp` | gold `44 100% 62%` | XP (gem) |
| `grape` | violet `262 100% 76%` | level, league, AI accents |
| `destructive` | red `355 92% 64%` | wrong, errors (`destructive-text` for copy) |
| `aurora-1..4` | violet → blue → cyan → volt | spectacle only: hero light, beams, celebrations |

Neutrals: background `228 20% 3.5%`, card `228 16% 6.5%`, muted `228 14% 10%`,
foreground `220 25% 96%`, muted-foreground `225 12% 66%` (AA on card), border `228 12% 14%`.
Tints are white at low alpha (`bg-white/[0.03]`, `border-white/10`) or a role at 10–15%.

Domain colours (`lib/domain-style.ts`): `text-X-300` on dark, `bg-X-500/15` wells and badges.

## Typography

- **Bricolage Grotesque** (`--font-sans`, `font-sans` / `.font-display`): one family with an
  optical-size axis, crisp as body copy and dramatic at display sizes. Display = 700,
  `-0.035em`, `text-wrap: balance`, hero clamp max 6rem.
- **Instrument Serif italic** (`--font-serif`, `.font-serif-accent`): one or two accent words,
  usually volt with `.text-glow`, on page titles, landing headings and celebration moments
  only. Settings, empty states and minor headings stay plain sans; an accent in every heading
  becomes a formula.
- **Martian Mono** (`--font-mono`, `.label-mono`): real data labels, counters, and the
  terminal. Not for headings or decorative kickers: card and section headings are
  sentence-case sans.

No gradient text: `.gradient-text` is solid volt. One exception: the decorative, aria-hidden
metal wordmark at the very bottom of the landing footer (`FooterWordmark`).

## Brand mark

"The Trace": one continuous path that climbs a 24-unit grid in three rows and stops short of a
detached node. The path is the streak, the rows are the levels, the node is today's lesson; as
a whole it reads as the S of SkillStreak. Rows at y = 5, 12, 19, columns at x = 6 and 18, every
bend a 3-unit 45° chamfer, stroke 3.6 with butt ends and miter joins, node r = 2.1.

- One source of truth: `components/brand/geometry.ts` (points, outline, waypoints). `Mark`
  draws it in `currentColor`; `BrandBadge` is the mark in dark ink on a volt tile beside the
  wordmark. `app/icon.svg` is the same path in volt on `#05070d`. Never hand-draw it elsewhere,
  and never use a lucide icon as the logo.
- Colour: volt on the dark ground, or dark ink on a volt tile. No gradients, no outline version.
- Motion: the badge has a slow light sweep at rest, and on hover the path redraws from its
  tail and the node lands. `LandingIntro` constructs it on its real grid (rows, columns,
  chamfer lines, eight waypoints), strokes the outline in, ignites the fill, then lights the
  node. `MarkOrbit` is the 3D version: the path draws itself as it scrolls in, the node lands
  last, nine domain nodes orbit, and a band of light crosses it every 6 s. Reduced motion gets
  the still mark in all three places.

## Emphasis

- Emphasis stays scarce: one emphasised element per region. Role colours appear only where
  they carry their meaning (ember on the streak, gold on XP); neutral icons elsewhere.
- Badges and pills mark the exception, not the rule: a label that would sit on every card is
  dropped, and a row of meta pills becomes one plain text line.
- Numbers: one large figure with a plain spec list beside it, not a row of equal glowing stat
  tiles. Don't repeat a number that is already on the page.

## Surfaces and light

- **Panel** (`.card-chunky`): near-black card, 1px hairline, a top-lip highlight, a deep drop
  shadow. `.card-press` lifts it toward the light on hover. Panels never nest.
- **Spotlight** (`.spotlight`): a soft light that follows the cursor inside a panel, plus a
  brighter rim where it meets the border. One global `SpotlightTracker` feeds every panel.
- **Glows** (`.glow-*`, `.text-glow`): only for things that are live (current node, alive
  streak, active tab, the main CTA).
- **Border beam** (`.border-beam`): a light that sweeps around a border. The single most
  important element on a screen only.
- **Atmosphere**: the hero's WebGL aurora (`AuroraShader`, half-resolution, paused off-screen),
  `.aurora-bg` light pools, `.grid-faint`, and a static film grain.

## Components

Lit buttons (`components/ui/button.tsx`): a bright face, an inner top highlight and a coloured
halo that grows on hover; press is a small scale-down. Variants: default (volt), secondary,
energy, grape, outline (hairline glass), ghost, destructive, link. Inputs: hairline, inset
shadow, volt focus ring. shadcn/radix primitives, `cva`, `cn()`, `sonner`, `lucide-react`,
`recharts`, `shiki`, `canvas-confetti` (aurora colours).

## Motion

framer-motion; ease `cubic-bezier(0.22, 1, 0.36, 1)`. Entrances rise out of a blur; rewards
spring; a headline number counts up. The hero copy scales back and fades as you scroll away,
and SignalBot follows from the bottom-right corner.

The landing hero answers the pointer (`HeroMidnight`, `HeroInteractive`, `heroFx`), all inside
the one `AuroraShader` context as extra uniforms: the curtains bow toward the cursor and a flick
drags and twists them; the pointer's path burns in as a volt streak that decays in ~0.6 s; a
click sends a shockwave ring through the light, and press-and-hold charges a bigger one. The
headline is a field of sprung letters (transform only, one rAF that sleeps at rest) that lean
away from the cursor, warm toward volt, and ride the shockwave. The two CTAs are magnetic with a
sheen that tracks the cursor. Phones get the tap ring and letter wave in the DOM, and the CSS
aurora leans with device tilt where no permission prompt is needed. Scrolling out narrows and
stretches the aurora. Reduced motion gets none of this: a still frame and still type.

View transitions (`next-view-transitions`)
morph a domain card into its roadmap header.
Every animation goes through `useReducedMotionSafe()`, and reduced motion gets a still or
crossfade alternative. This is a hard invariant.

## Copy

Plain, specific and confident, written for students learning tech. Use real facts (9 domains,
582 topics, 5-question quizzes, pass at 3/5, 37 Arsenal tools, 8 badges), never rounded-up
claims like "580+". No emoji in UI text, toasts or mascot lines, no em-dash constructions, and
no stock marketing words (unlock, elevate, supercharge, seamless) or empty triads.
