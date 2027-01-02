# Contributing

Thanks for wanting to help. This project is meant to be friendly to first-time contributors:
plain TypeScript, no UI framework, and tests that run without any network or API key.

## Get it running

You need [Node.js](https://nodejs.org) 24 or newer.

```sh
npm install && npm run dev
```

Open <http://localhost:5173>. The first run pulls this week's asteroids, the open natural events,
the latest Earth photos and the Kp index into a local cache. No account and no API key are needed
for that. Only the list of eruptions on the space weather page needs a (free) NASA key; without
one it may say "has not arrived yet" while the rest of that page works. See the README, "API key".

Before you open a pull request:

```sh
npm run check        # lint, typecheck, unit tests, build, bundle budget
npm run test:e2e     # browser smoke tests (first time: npx playwright install chromium)
```

CI runs the same two commands, plus a gitleaks secret scan of the full git history, on every pull
request.

## Specs (OpenSpec)

New features, new screens, and changes that touch 3 or more files start as an
[OpenSpec](https://github.com/Fission-AI/OpenSpec) change, opened as a draft pull request.
Specs in `openspec/specs/` describe the real, shipped app. Archive a change only after it has
been released.

This repository was initialized with OpenSpec 2.5.0 (`openspec init --scope project`). Project
context lives in [`openspec/config.yaml`](openspec/config.yaml). `openspec/specs/` starts empty
on purpose: OpenSpec is brownfield-first, and specs grow from archived changes.

The shared skills live in `.agents/skills/`. Claude Code and Grok Build read copies in
`.claude/skills/` and `.grok/skills/`, so a Windows checkout still loads them without Git
symlink support. After `openspec update`, keep those folders as copies if the update writes
links.

Install the CLI (see [OpenSpec installation](https://openspec.dev/docs/installation)):

```sh
# Standalone binary (macOS / Linux)
curl -fsSL https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/scripts/binary/install.sh | sh

# Or npm (Node.js 22.20.0 or newer)
npm install -g @fission-ai/openspec@2.5.0
```

Then, from the repository root:

```sh
openspec list
openspec validate --all
```

To create the first change, ask your coding assistant to propose a change (skill
`/openspec-propose`). That writes `openspec/changes/<name>/` with `proposal.md`, delta specs,
`design.md` when the change needs one, and `tasks.md`. Review those files before any product
code is written. `openspec new change <kebab-case-name>` only creates the empty change folder;
`openspec validate` then expects delta specs (or `skip_specs: true` for a tooling-only change).
After the change ships, archive it so the main specs stay true.

## Ground rules

These come from who the site is for: curious non-experts, students and teachers, mostly on phones.

1. **Every number has a unit, a comparison and a source.** Comparison maths and its reference
   values live in [`src/shared/compare.ts`](src/shared/compare.ts), each with a source link, and are
   unit tested. Do not put comparison logic anywhere else.
2. **Calm and accurate, never alarmist.** No "killer asteroid", no exclamation marks, no countdowns
   to doom. If an object will not hit, say so first. Hypothetical estimates state their assumptions.
3. **Explain jargon where it appears,** in one or two sentences
   ([`src/shared/glossary.ts`](src/shared/glossary.ts)).
4. **The 3D view is never the only way.** Anything you can do with a pointer must work from the
   keyboard, read sensibly in a screen reader, respect `prefers-reduced-motion`, and have a 2D
   equivalent when WebGL is missing (`?no3d`).
5. **The browser never calls an upstream API** and never sees an API key. Data flows
   cron -> Worker -> KV -> `/api/*` -> browser, and nowhere else.
6. **Stay inside Cloudflare's free plan.** That is why there is one cron trigger and one job per run.

## Code conventions

- TypeScript everywhere, strict. Imports use explicit `.ts` extensions (Node runs our scripts
  directly, without a build step).
- Shapes shared by the Worker and the site are zod schemas in
  [`src/shared/types.ts`](src/shared/types.ts). The site imports them with `import type` only, so
  zod never ships to the browser (a unit test fails on a value import; put shared helpers in
  another file under `src/shared/`).
- **Styling uses design tokens only.** Every colour, size, radius, blur and duration is a CSS custom
  property in [`src/web/styles/tokens.css`](src/web/styles/tokens.css). No hex codes or pixel values
  in other stylesheets or in TypeScript. The 3D scene reads its colours from the same tokens.
  There are two accent colours, selection cyan and hazard coral, and no others.
- Numbers, dates and units are set in Geist Mono (the `mono()` helper or the `.mono` class).
- Times are shown in the visitor's own time zone, via the helpers in `src/web/lib/time.ts`.
- No new runtime dependencies without a good reason in the pull request. The JavaScript budget is
  250 KB gzipped per page, not counting three.js, and `npm run size` enforces it.
- Prettier formats everything (`npm run format`).

## Tests

- **Unit tests never touch the network.** Normalizers are tested against recorded responses in
  `test/fixtures/`, including a malformed-response case for each one.
- **Browser tests run against a local Worker** whose KV is seeded from the same fixtures, with the
  clock pinned to the fixture week.
- If you change what a page shows, update or add a Playwright test for it.

## Adding or changing a data source

Do these in order. The order matters: it is what keeps guesses out of the code.

1. **Fetch it once and record it.** Add the request to
   [`scripts/record-fixtures.ts`](scripts/record-fixtures.ts) and run `npm run fixtures:record`.
   API keys are scrubbed from recorded files; check the diff anyway.
2. **Write down the fields you depend on** in
   [`test/fixtures/FIELDS.md`](test/fixtures/FIELDS.md), with units and anything surprising.
3. If the source is down or its shape is not what the docs say, **stop and open an issue.** Do not
   guess.
4. Add the normalized shape to `src/shared/types.ts` and a normalizer in `src/worker/sources/`.
   Validate the upstream response with zod, normalize, then validate the result.
5. Add tests against the fixture: a good response, a malformed one, an empty one.
6. Give the job a slot in [`src/worker/schedule.ts`](src/worker/schedule.ts) (one job per slot; the
   schedule test will tell you if two collide) and add it to `src/worker/jobs.ts`.
7. Credit the source on every page that uses it.

Do not use NASA's Mars Rover Photos API. Its backend is gone.

## Adding a page

1. Create `src/web/<route>/index.html` and its entry script, and list it in `vite.config.ts`.
2. Reuse `styles/feature.css` for the layout (title, scene, sticky timeline, panel),
   `styles/panel.css` for the detail card and list, `lib/timeline.ts` for the timeline,
   `lib/scene-parts.ts` for stars, glow and reading tokens in a 3D scene, and `lib/globe.ts` and
   `lib/flat-land.ts` if the page shows the Earth (3D globe with day and night; flat map for 2D).
3. Open with a guided tour of 4 to 7 stops built from live data (`src/shared/tour.ts`,
   `src/web/lib/tour-ui.ts`): skippable, keyboard and swipe, first visit only, never automatic with
   reduced motion.
4. Add its headline to `/api/summary` and a card on the home page.
5. Add a Playwright spec: page loads, canvas renders, headline has real data, no console errors.

## Commits and pull requests

- Small commits with a clear first line: `feat: ...`, `fix: ...`, `test: ...`, `docs: ...`.
- One topic per pull request. Say what you changed, why, and how you checked it. A screenshot at
  phone width helps a lot for anything visual.
- Never commit secrets. `.dev.vars` is git-ignored; keep it that way.

## Questions

Open an issue. There are no silly ones.
