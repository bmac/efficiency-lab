# Efficiency Lab

Small interactive simulations about how production gets cheaper, steadier and faster. Most are based on Brian Potter's *The Origins of Efficiency*; the rest come from the classics of process control, such as Deming's red beads and Shewhart's control charts.

Each lab is a "sheet" in a drafting room. Pull a lever, read the gauge, and feel the conclusion before you read it. The home page lists every sheet; the catalog itself lives in `LABS` in `app/ui/shell.tsx`.

## Run it

Needs Node 24 (see `.node-version`).

```sh
npm i
npm run dev
```

Then open http://localhost:44100. Set `PORT` to use another port.

| Command | What it does |
| --- | --- |
| `npm run dev` | Serve and restart on changes |
| `npm run start` | Serve |
| `npm test` | Run the tests |
| `npm run typecheck` | Check types |

## How it's built

A server-rendered [Remix 3](https://remix.run) app, pinned to a beta release, with no database and no client build step. Each page renders on the server, then its lab component hydrates in the browser.

- `app/controllers/<lab>/` holds everything one lab owns: route handler, page, interface and simulation.
- `app/ui/` holds the shared drafting-room look: page chrome, panels, sliders, buttons and the control chart.
- `app/stats.ts` holds the seeded random numbers and control-chart math.
- `docs/prds/` holds a design doc for most labs, built and unbuilt. Check `LABS` to see what has shipped; the status line in each doc isn't kept up to date.

To add a lab, follow the checklist in [AGENTS.md](AGENTS.md#adding-a-lab).
