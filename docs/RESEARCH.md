# AEROSHIFT 2.0 — review, research, and redesign

## Product direction

AEROSHIFT remains a game that is understandable in one sentence, playable with one thumb, visually distinctive without downloaded art, and able to produce a fresh run every time.

The original loop was sound: **hold to accelerate upward, release to fall, collect energy, and time an EMP while the city scrolls past**. The hover coupe was not. Its wheels and horizontal exhaust suggested driving, while the actual verb was continuous vertical thrust. Version 2 reframes the player as **KITE–07, a jetpack courier recovering light cells and relighting districts behind a security grid**.

The redesign preserves the input and fixed-step flight model rather than adding controls. Depth comes from route choice, precision crossings, obstacle patterns, speed, and power timing.

## Full-game review

| Area | Original issue | Version 2 decision |
| --- | --- | --- |
| Player fantasy | A wheeled hover car did not explain free vertical flight or the EMP/suit powers. | A helmeted courier with twin downward thrusters, a scarf, a light-cell chest core, and suit-based powers. |
| Input feedback | Rear exhaust and “rise / glide” language weakened the connection between holding and climbing. | Downward flames grow on hold; the HUD explicitly says “hold to thrust / release to fall.” |
| Score mastery | FLOW increased for every surviving gate and drone, making it mostly a survival counter. | Clean gates are sampled at the pylon center. Consecutive clean crossings build FLOW; an off-center crossing resets it. |
| Route choice | Five shards formed almost the same safe center line through every gate. | Later cell trails arc away from center. Players choose faster EMP charge or an easier clean crossing and can still recover between hazards. |
| Moving-gate fairness | Pickups retained their initial height when a gate moved, and extreme moving trails could lead the taller pilot into a corridor boundary. | Every gate-linked pickup inherits the gate's vertical delta, and gate-center bounds account for trail reach, movement amplitude, pickup bob, and pilot height. |
| Power scoring | Overdrive doubled passive distance points but not pickups, gates, drones, or EMP destruction despite its description. | One score-award path doubles every award during Overdrive; faster travel remains an additional benefit. |
| Sector purpose | Sectors were primarily palette swaps, and only the first HUD dot was ever highlighted. | District crossings deliver charge, award a bonus, brighten city windows, announce the delivery, and light the correct sector dots. |
| Run persistence | A potential best was stored only on crashing; restart or menu exit discarded it. | Best-score commit also happens before restart and menu reset. Version 2 uses a separate key because scoring changed. |
| Determinism | Camera shake and particle variation consumed the same random stream as procedural generation. | Gameplay and cosmetic random streams are separate. |
| Hazard readability | A rotating hexagon read as an abstract mine rather than part of the city's security system. | Security drones now have paired rotors, a red eye, and a visible scanning cone. |

## Character research and alternatives

| Candidate | Fit with the existing mechanic | Decision |
| --- | --- | --- |
| Hover car / bike | Weak. Ground-vehicle silhouettes and rear propulsion do not explain repeated upward acceleration. | Rejected. |
| Conventional rocket or plane | Compatible with the sky, but forward thrust still does not directly explain the vertical verb, and the result would be a generic cave flyer. | Rejected. |
| Bird or flying creature | Flapping can explain lift, but EMP, Chrono, and Aegis would need a second, unrelated fiction. | Rejected. |
| **Jetpack courier** | **Strong. Hold visibly fires downward jets; release restores gravity. The same suit can plausibly carry a shield, time field, Overdrive, and EMP.** | **Selected.** |

The goal was not to imitate a particular character. The pilot uses an original vector silhouette designed for this canvas: bright helmet and chest cell for recognition, dark limbs for a compact hitbox, twin tanks for the input metaphor, and a warm scarf for motion against the cyan city.

## Research findings

### 1. The avatar should embody the one-button verb

Tim Rogers' analysis of *Jetpack Joyride* emphasizes that touch duration fires the character's jetpack: short bursts produce small climbs, longer holds produce larger climbs, and mastery comes from reading the obstacle context. The useful lesson is not the specific character or theme; it is the direct relationship among input, visible propulsion, gravity, and motion.

**Implementation:**

- Holding any flight input visibly increases downward jet length and thrust particles.
- Releasing shrinks the jets and restores the asymmetric gravity curve.
- The courier leans only modestly, preserving a human silhouette rather than rotating like a vehicle.
- The pre-input hover uses small stabilizer jets, so the ready state remains physically coherent.
- The hitbox, shield shape, trail origin, and boundary recovery all changed with the avatar instead of retaining car geometry.

Source: [Game Developer — Let's Talk About Touching: Making Great Touchscreen Controls](https://www.gamedeveloper.com/design/let-s-talk-about-touching-making-great-touchscreen-controls)

### 2. A runner needs warm-up, calibration, reward, challenge, and rest

Marcelo Raimbault's runner progression breakdown recommends a safe warm-up, an almost unfailable first challenge, explicit rewards, and changes of intensity. The existing pre-input hover and constrained first gates were useful foundations.

**Implementation:**

- The world waits before the first input; the first gate is centered and the opening two gates have extra clearance.
- The first two cell trails stay on the clean line, teaching collection and precision together.
- Off-center trails arrive only after that calibration.
- Powers arrive in the safe center of their gate.
- Moving gates and drones remain absent from the opening section.
- Sector delivery bonuses provide a reward beat without interrupting the run.

Source: [Game Developer — Studying gameplay progression on runners](https://www.gamedeveloper.com/design/studying-gameplay-progression-on-runners)

### 3. Procedural generation must preserve readable patterns

Orçun Nişli's endless-runner analysis favors pattern recognition, small variations, speed-proof sections, and gradual mechanic introduction over unconstrained random obstacles.

**Implementation:**

- Gate centers still follow a constrained random walk.
- Spacing is based on current speed, preserving a reaction-time window as speed rises.
- Cell trails use bounded offsets and arcs that remain inside the gate opening.
- Gate-center bounds subtract the full trail reach, movement amplitude, pickup bob, and pilot half-height. Even the visible outer edge of an extreme moving trail remains inside the safe corridor; an extreme-request regression test covers both boundaries.
- Gate-linked pickups move by exactly the same vertical delta as moving gates.
- Drone height is sampled once, avoiding an initial-position snap on the first update.
- Clean precision is sampled once at the gate center and awarded only after the trailing edge is cleared.
- EMP-destroyed gates cannot later award a pass or combo.

Source: [Endless Runners: Procedural Map Generation and Difficulty Curves](https://www.orcunnisli.com/post/2015/11/22/endless-runners-procedural-map-generation-and-difficulty-curves)

### 4. Mobile input should use Pointer Events and explicit gesture ownership

Pointer Events provide one input model for touch, mouse, and pen. Pointer capture keeps a press active if the pointer leaves the canvas. MDN documents `touch-action` as the declarative way to prevent browser panning from taking over a game gesture.

**Implementation:**

- One pointer pipeline drives mouse, pen, and touch thrust.
- The canvas uses `touch-action: none` and pointer capture.
- `pointercancel`, lost capture, window release, and keyboard release clear thrust.
- Separate UI targets handle pause, audio, and EMP.
- The layout uses safe-area insets and `100dvh`; portrait and landscape are both supported.

Source: [MDN — Pointer events](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events)

### 5. High-DPI rendering needs a performance ceiling

A canvas should size its backing buffer for device pixel ratio while keeping simulation coordinates independent. An uncapped buffer wastes fill rate on high-density phones.

**Implementation:**

- Backing resolution follows device pixel ratio, capped at 2×.
- Simulation uses a stable 720-unit vertical world and derives width from the viewport.
- A fixed 60 Hz simulation with an elapsed-time cap keeps physics stable after frame stalls.
- Speed and gate clearance adapt to narrow viewports.
- Particle counts are capped, with a lower budget for reduced-motion users.
- Old entities are removed and observers are cleaned up on component destruction.

Sources: [MDN — Canvas API](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API), [MDN — devicePixelRatio](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio)

### 6. Browser audio must begin with a user gesture

MDN recommends creating or resuming an audio context from a user gesture and providing explicit sound controls.

**Implementation:**

- The context is created or resumed by Start, Resume, or a sound-control gesture.
- Oscillators synthesize the jetpack, soundtrack, pickup, clean-gate, collision, and power sounds locally.
- Clean gates have a brighter two-note cue than an ordinary pass.
- Mute remains visible and persists locally; all nodes and timers are cleaned up on teardown.

Source: [MDN — Web Audio API best practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices)

### 7. Motion accessibility applies to canvas as well as CSS

Reduced-motion preferences should reduce nonessential animation rather than remove essential gameplay information.

**Implementation:**

- CSS transitions and ambient UI animation collapse under `prefers-reduced-motion`.
- Camera shake, speed lines, scarf/leg movement, particle density, and nonessential scanlines are reduced or removed.
- Thrust, hazard telegraphs, gate markers, and score feedback remain intact.

Source: [MDN — prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion)

### 8. Astro islands fit a lightweight static game shell

Astro ships static HTML by default and hydrates only interactive islands. Canvas simulation stays in plain TypeScript to avoid rerunning UI framework renders every frame. Svelte receives throttled snapshots for HUD updates.

Sources: [Astro — Islands architecture](https://docs.astro.build/en/concepts/islands/), [Astro — Svelte integration](https://docs.astro.build/en/guides/integrations-guide/svelte/)

### 9. A mobile HUD should expose decisions, not build a dashboard

Phone HUD guidance favors a clear play path, minimal decision-relevant readouts, and narrow strips or chips over stacked panels. Ability and buff conventions likewise favor distinct icons with a short numeric duration over labeled stat cards. Touch sizing applies to interactive controls, not informational badges.

**Decision:** at widths up to 1024px, AEROSHIFT uses one compact flight deck: score and FLOW share a row, Aegis/Chrono/Overdrive become 40px color- and shape-coded badges with armed/second readouts, and transient messages become small chips without repeating power countdowns. The radial EMP control is the only compact charge meter and stays comfortably tappable; the separate rectangular EMP panel remains desktop-only. Header controls retain 44px targets, all edge HUD respects safe-area insets, and the canvas remains edge-to-edge at `100dvh`. Desktop geometry and gameplay rules do not change.

Sources: [Floow — How to Make a Game App UI](https://www.floow.design/blog/how-to-make-a-game-app-ui), [Partii — Game UI](https://partii.games/docs/build/game-ui), [Stray Spark — Ability & Buff System for Action RPGs](https://www.strayspark.studio/blog/ability-buff-system-action-rpgs-ue5)

## Gameplay rules after the redesign

| System | Rule |
| --- | --- |
| Ordinary gate | 20 base points and 3% EMP charge; resets FLOW. |
| Clean gate | Center sampled within `max(24, gap height × 16%)`; 40 × current FLOW base points and 6% EMP charge. |
| FLOW | Consecutive clean gates only, capped at ×8. A normal gate or shield hit resets it. |
| Light cell | 50 base points with a small FLOW bonus and 12.5% EMP charge. |
| Security drone pass / EMP disable | 75 base points; a drone pass also grants 3% EMP charge. |
| Overdrive | Doubles every score award for five seconds, including passive distance and event awards. |
| District delivery | 1,200 m and 3,200 m; 500 × district index base points, relighting, and visual feedback. |
| Base gate gap | 292 units initially, easing to 218 units, plus 12 on narrow screens. |
| Gate interval | Roughly 1.7–2.3 seconds depending on speed and opening assistance. |
| Difficulty cap | Reached at 6,000 m. |
| Best score | Stored under `aeroshift-courier-best`; committed on crash, restart, or menu exit. |

## Deliberate scope choices

- No downloaded sprite or audio packs: the new pilot, drone, scenery, and effects remain generated assets.
- No account or network leaderboard: scores stay private and work without a backend.
- No virtual joystick or additional movement button: direct hold/release remains the core skill.
- No mandatory orientation screen: both orientations remain usable.
- No random upgrade economy: every run starts with the same suit and powers are found in play.
- No finite ending: district deliveries provide visible milestones while preserving the endless high-score loop.
- The `/aeroshift/` production path and AEROSHIFT identity remain unchanged, avoiding unrelated deployment and repository migration.

## Future improvements

1. Handcrafted multi-gate pattern families with explicit rest chunks and deterministic engine-level reachability tests.
2. Seeded daily delivery with a shareable result code.
3. Real visual-regression snapshots and engine integration tests for moving-gate pickups, clean-crossing timing, and power scoring.
4. Optional gamepad input, remappable controls, and mobile WebKit browser coverage.
5. Installable offline mode with a service worker and locally stored replay ghosts.
