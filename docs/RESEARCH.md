# AEROSHIFT research and design decisions

## Product direction

The goal is a game that is understandable in one sentence, playable with one thumb, visually distinctive without external art, and able to produce a fresh run every time. The chosen loop is **hold to climb, release to descend, collect energy, and trigger powers while the city scrolls past**.

Research favored a small moveset with depth coming from obstacle patterns, speed, route choice, and power timing rather than additional buttons.

## Research findings

### 1. Procedural generation must preserve readable patterns

Orçun Nişli's analysis of endless-runner generation emphasizes pattern recognition, small variations, speed-proof sections, and a gradual introduction of mechanics. Purely independent random obstacles make difficulty erratic and can create impossible combinations.

**Implementation:**

- Gate centers follow a constrained random walk instead of unconstrained random positions.
- Spacing is calculated from current world speed, preserving a reaction-time window as speed rises.
- The first two gates have extra clearance and spacing.
- Moving gates and drones are introduced only after the opening section.
- Secondary hazards appear between gates rather than on top of them.
- Gate amplitude and vertical travel remain capped at maximum difficulty.
- Power pickups use the safe center of a gate, and shard trails teach the intended route.

Source: [Endless Runners: Procedural Map Generation and Difficulty Curves](https://www.orcunnisli.com/post/2015/11/22/endless-runners-procedural-map-generation-and-difficulty-curves)

### 2. Mobile input should use Pointer Events and explicit gesture ownership

Pointer Events provide one input model for touch, mouse, and pen. Pointer capture keeps a press active if the pointer leaves the canvas. MDN also documents `touch-action` as the declarative way to prevent browser panning from taking over a game gesture.

**Implementation:**

- One pointer pipeline drives mouse, pen, and touch flight.
- The canvas uses `touch-action: none` and pointer capture.
- `pointercancel`, lost capture, window release, and keyboard release all clear thrust.
- Separate, minimum 40–86 px UI targets handle pause, audio, and EMP.
- The layout uses safe-area insets and `100dvh`.
- Portrait is fully playable; landscape is supported but never required.

Source: [MDN: Pointer events](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events)

### 3. High-DPI rendering needs a performance ceiling

A canvas should size its backing buffer for device pixel ratio while keeping simulation coordinates independent. An uncapped buffer wastes fill rate on high-density phones.

**Implementation:**

- Backing resolution follows device pixel ratio, capped at 2×.
- Simulation uses a stable 720-unit vertical world and derives width from the real viewport.
- A fixed 60 Hz simulation with an elapsed-time cap keeps physics stable after frame stalls.
- Speed and gate clearance adapt to narrow viewports.
- Particle counts are capped, with a lower budget for reduced-motion users.
- Old entities are removed and device-resize observation is cleaned up on component destruction.

Sources: [MDN: Canvas API](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API), [MDN: devicePixelRatio](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio)

### 4. Browser audio must begin with a user gesture

MDN recommends creating or resuming an audio context from a user gesture and giving users explicit sound controls. This avoids autoplay failures and unwanted audio.

**Implementation:**

- The audio context is created/resumed by Start, Resume, or a sound-control gesture.
- Oscillators synthesize engine, soundtrack, pickup, collision, and power sounds locally.
- Mute is always visible and persists locally.
- Pausing releases the engine sound and lowers the music bus.
- All oscillators, timers, nodes, and the context are cleaned up on teardown.

Source: [MDN: Web Audio API best practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices)

### 5. Motion accessibility applies to canvas as well as CSS

Reduced-motion preferences should reduce nonessential animation rather than remove essential gameplay information.

**Implementation:**

- CSS transitions and ambient UI animation collapse under `prefers-reduced-motion`.
- The engine observes the same media query at runtime.
- Camera shake, speed lines, particle density, and nonessential scanlines are reduced or removed.
- Gameplay movement and hazard telegraphs remain intact.

Source: [MDN: prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion)

### 6. Astro islands fit a lightweight static game shell

Astro ships static HTML by default and hydrates only interactive islands. The official Svelte integration supports Svelte 5. The static output needs no production server or backend.

**Implementation:**

- Astro owns metadata, self-hosted fonts, the static shell, and production base paths.
- One `client:load` Svelte island owns menus and HUD state.
- Canvas simulation stays in plain TypeScript to avoid rerunning UI framework renders every frame.
- Svelte receives throttled snapshots for HUD updates.

Sources: [Astro: Islands architecture](https://docs.astro.build/en/concepts/islands/), [Astro: Svelte integration](https://docs.astro.build/en/guides/integrations-guide/svelte/)

### 7. Project-page base paths must match the repository

Astro's deployment guide requires a repository base for project pages. For the requested custom-domain subpath, the domain belongs on the account's root Pages site and project pages inherit it.

**Implementation:**

- `site` is `https://shubhamtatvamasi.com`.
- `base` is `/aeroshift`.
- Static assets and canonical metadata derive from Astro's base URL.
- The manifest uses the same scope.
- GitHub Actions verifies and tests before deployment and skips deployment for pull requests.

Source: [Astro: Deploy to GitHub Pages](https://docs.astro.build/en/guides/deploy/github/)

## Gameplay tuning

| System | Opening | Maximum difficulty |
| --- | --- | --- |
| Base gate gap | 310 units | 218 units, plus 12 on narrow screens |
| Gate interval | About 1.9–2.3 seconds | About 1.7–2.1 seconds at higher speed |
| Gate vertical travel | None initially | 34-unit amplitude |
| World speed | Viewport-scaled, 220 minimum | Capped incremental increase |
| Combo | +1 per cleared hazard | ×8 cap |
| EMP charge | 12.5% per shard, 4% per cleared hazard | 100% activation threshold |

Difficulty reaches full strength at 6,000 meters. Sector changes at 1,200 and 3,200 meters create intermediate visual goals without interrupting a run.

## Deliberate scope choices

- No downloaded sprite or audio packs: generated assets keep the visual identity coherent and the payload small.
- No account or network leaderboard: best-score storage is private, instant, and works offline after load.
- No virtual joystick: direct hold/release input is clearer and leaves room for a dedicated EMP target.
- No mandatory orientation screen: both orientations remain usable.
- No random upgrade economy: powers arrive inside the run so every attempt starts on equal footing.

## Future improvements

1. Seeded daily challenge with a shareable result code.
2. Optional gamepad input and remappable keyboard controls.
3. Additional handcrafted gate-pattern families and a boss encounter.
4. Installable offline mode with a service worker and maskable PNG icons.
5. Recorded replay ghosts stored locally.
