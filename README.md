# AEROSHIFT

A futuristic, mobile-friendly 2D **jetpack courier game** built with **Astro**, **Svelte 5**, and a dependency-free TypeScript canvas engine. All character art, scenery, particles, music, and effects are generated in code. Fonts are self-hosted.

**Production URL:** [shubhamtatvamasi.com/aeroshift/](https://shubhamtatvamasi.com/aeroshift/)

## Play

You are **KITE–07**, a sky courier carrying light through a city under security lockdown. Recover scattered light cells, cross district beacons, and keep the delivery alive.

- **Hold** the screen, `Space`, `W`, or `↑` to fire the jetpack and rise.
- **Release** to stop thrust and fall.
- Collect light cells and clear gates to charge the EMP.
- Press `X`, `Shift`, or the on-screen **Pulse** button at 100% charge to disable nearby security.
- Cross a gate near its cyan center ticks for a **Clean Line**. Consecutive clean gates build FLOW and multiply the gate award.
- Follow cell trails for faster EMP charge, or stay near the clean line for a safer route and a higher gate combo.
- Press `Esc` or `P` to pause.
- The courier hovers before your first input, so there is time to learn the controls.

Districts relight at **1,200 m** and **3,200 m**, with a delivery bonus and a visual change in the city. The route then continues as an endless score run.

### Suit systems

| Power | Effect |
| --- | --- |
| **Aegis** | Absorbs one collision, then grants a brief recovery window. |
| **Chrono** | Slows the world for six seconds while flight controls remain responsive. |
| **Overdrive** | Five seconds of invulnerability, double score awards, faster flight, and pickup magnetism. |
| **EMP Pulse** | Player-triggered shockwave that disables security hazards in its path. |

Runs include three visual sectors, constrained procedural gates, moving gates with synchronized pickup trails, security drones, clean-gate combos, instant retries, synthesized sound, and a locally persisted best score. Version 2 uses a new best-score key because its scoring rules differ from the original hovercraft edition.

## Develop

Requires Node.js 24 or newer.

```sh
npm ci
npm run dev
```

Open the local URL printed by Astro. The development base path is `/aeroshift/`.

```sh
npm run check       # Astro, TypeScript, and Svelte diagnostics
npm test            # Gameplay math and generation tests
npm run build       # Static production build in dist/
npm run preview     # Preview the production build
```

### Browser tests

```sh
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser suite runs against the production preview and checks hover/launch, keyboard and touch controls, dialog focus, pause/resume, sound persistence, menu restoration, the no-JavaScript fallback, and phone/tablet layouts. On macOS, an existing Chrome installation can be used without downloading Chromium:

```sh
CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' npm run test:e2e
```

## Deploy with GitHub Actions

The repository should be named **`aeroshift`** to match the configured base path.

1. Create `ShubhamTatvamasi/aeroshift` on GitHub and push this project to its `main` branch.
2. In **Settings → Pages**, choose **GitHub Actions** as the source.
3. The workflow in `.github/workflows/deploy.yml` checks, tests, builds, and deploys the site on every push to `main`. Pull requests run verification without deploying.
4. Keep `shubhamtatvamasi.com` configured as the custom domain on the account's root Pages site. Project sites then inherit it at `https://shubhamtatvamasi.com/aeroshift/`.
5. Do **not** add a `CNAME` file to this repository for the desired subpath setup. Assigning the domain directly to this project would map the domain root to the game instead.

Until the custom domain is inherited, the default project address is `https://shubhamtatvamasi.github.io/aeroshift/`.

A valid sitemap is included at `/aeroshift/sitemap.xml`. Since crawlers read `robots.txt` at the origin root, the root Pages site should also reference `https://shubhamtatvamasi.com/aeroshift/sitemap.xml` for reliable discovery.

If the repository is renamed, update `base` in `astro.config.mjs`, `start_url`/`scope`/icon paths in `public/manifest.webmanifest`, and the URLs in `public/robots.txt` and this file.

## Project map

```text
src/pages/index.astro       Static metadata and page shell
src/components/Game.svelte  Menus, HUD, dialogs, and accessible controls
src/game/engine.ts          Fixed-step simulation, procedural world, and canvas art
src/game/audio.ts           Web Audio music, jetpack, and effects
src/game/utils.ts           Collision math, clean-gate rules, and difficulty
src/styles/global.css       Responsive neon interface
tests/                      Unit tests
e2e/                        Browser and responsive-layout tests
docs/RESEARCH.md            Review, research, and redesign decisions
```

Best scores and mute preferences stay in browser storage. No account, analytics, backend, or third-party runtime service is required.

## License

MIT © 2026 Shubham Tatvamasi
