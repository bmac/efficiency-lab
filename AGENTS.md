# Efficiency Lab Agent Guide

Interactive simulations of ideas from *The Origins of Efficiency* and classic process control. See `README.md` for the overview.

## Commands

```sh
npm i
npm run dev
npm test
npm run typecheck
```

This is Remix 3 beta, not React or Remix 2. Read `./.agents/skills/remix/SKILL.md` before writing components or routes.

## Layout

- `app/routes.ts` defines the URLs and `app/router.ts` maps them to handlers.
- `app/assets.ts` lists which source files the browser may load.
- `app/controllers/<lab>/` holds everything one lab owns. Single-file routes, such as `home.tsx`, stay flat.
- `app/ui/` holds UI shared between labs. `shell.tsx` has the design tokens (`T`), the `LABS` catalog and the shared controls.
- `app/stats.ts` holds seeded random numbers and control-chart math.
- `docs/prds/` holds the design docs.

Put code in the narrowest owner first, and move it to `app/ui/` only when a second lab needs it. Don't add catch-all directories like `app/lib/` or `app/components/`.

## Adding a lab

Start from its PRD in `docs/prds/` if there is one. A lab folder usually has:

- `controller.tsx`: the route handler
- `page.tsx`: wraps the lab in `Layout`
- `lab.tsx`: the interface, exported through `clientEntry`
- a plain `.ts` file for the simulation, named for what it models (`mill.ts`, `works.ts`)

Then register it:

1. `app/routes.ts`: the URL.
2. `app/router.ts`: the handler.
3. `app/assets.ts`: allow the lab's folder, plus any new shared module it imports. Without this the page still renders and its route test still passes, but nothing on it works in the browser.
4. `app/ui/shell.tsx`: the slug type and an entry in `LABS`. Take the next free sheet number and use it for the lab's figure numbers too.
5. `app/controllers/home.tsx`: catalog art for a new `schema` value in `CatalogSchema`. Without it the card silently shows the five-station art.
6. `test/router.test.ts`: a check that the page renders.

## Simulations

- Keep the simulation free of UI imports so it can be tested directly.
- Use `mulberry32` from `app/stats.ts`, never `Math.random()`, inside a simulation. The same seed must replay the same run. Picking a new seed with `Math.random()` in the interface is fine.
- Test what the lab claims to teach, not just the arithmetic. If the page says one strategy beats another, a test should fail when it doesn't.
- If the model contradicts the PRD, trust the model: change the copy, and say so in the pull request.
- Don't store a chart point per frame. Long runs then need thinning, which can erase the early curve.

## Interface

- In a component that redraws, give each mapped list its own parent element (`<g>` in SVG). Keyed lists beside unkeyed or conditional siblings have left old nodes on screen and moved panels out of order.
- Keep the controls used during a run next to the thing they control, including on a phone, where the sidebar drops below the charts.

## Before you finish

Run the tests and the typecheck, then play the lab in a real browser at desktop and phone widths. Run it twice without reloading, because leftover drawing only shows up on the second run.
