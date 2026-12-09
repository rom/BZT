# Design and architecture

BZT is a first-person tank battle in the spirit of the 1980 vector arcade
games: wireframe tanks on a flat plain, mountains on the horizon, and a
radar sweep. It has two parts:

* a **Go server** (`cmd/bzt`, `internal/...`): one static binary that
  serves the web client (embedded), keeps the Top 10 tables and confines
  itself with Landlock, seccomp, and dropped capabilities;
* a **browser client** (`web/`): plain ES modules, no framework and no
  build step. A small software 3D engine draws everything on a Canvas 2D,
  and Web Audio synthesises the music and the sound effects.

```
 ┌───────────── browser ─────────────┐          ┌────────── bzt (Go) ──────────┐
 │ main.js  screens, loop, HUD       │  GET /   │ embedded web/ (gzip + ETag)  │
 │ game.js  simulation (no DOM)      │◄─────────┤ CSP and security headers     │
 │ render.js + engine3d.js + models  │          │                              │
 │ audio.js + music.js  (Web Audio)  │  /api/*  │ config · round tokens        │
 │ input.js keys, pads, touch        ├─────────►│ scores (HMAC, plausibility)  │
 │ settings.js (localStorage)        │          │ data/scores.json, round.key  │
 └───────────────────────────────────┘          │ Landlock · seccomp · no caps │
                                                └──────────────────────────────┘
```

* [Repository layout](#repository-layout)
* [Server](#server)
* [Client](#client)
* [The 3D engine](#the-3d-engine)
* [Simulation](#simulation)
* [Rendering and effects](#rendering-and-effects)
* [Audio and music](#audio-and-music)
* [Input](#input)
* [Sectors](#sectors)
* [Responsive layout](#responsive-layout)
* [Arcade launcher integration](#arcade-launcher-integration)
* [Tests](#tests)

## Repository layout

| Path | Contents |
|------|----------|
| `cmd/bzt` | `main`: configuration, start-up order, signals |
| `internal/config` | defaults, JSON file, environment, flags, validation |
| `internal/server` | HTTP handlers, static files, headers, TLS, rate limit |
| `internal/scores` | Top 10 store, round tokens, plausibility checks |
| `internal/harden` | Landlock, seccomp, capabilities, rlimits, user switch |
| `web/` | the client (embedded into the binary by `web/embed.go`) |
| `test/web` | Node tests for the game logic, engine and music |
| `configs/` | example configuration files |
| `deploy/` | systemd units, SELinux and AppArmor policies, arcade catalog entry |
| `scripts/` | certificates (self-signed, Let's Encrypt), install, arcade |
| `docs/` | this documentation and screenshots |

## Server

### Start-up order

The order matters for security: everything that needs privileges or wide
file system access happens first, then the process locks itself down,
then it starts serving.

1. **Configuration.** Defaults, then the JSON file (`-config` or
   `BZT_CONFIG`), then `BZT_*` environment variables, then command line
   flags. Unknown JSON fields are errors, so typos do not go unnoticed.
   Relative paths in the file are resolved against the file's directory.
2. **Score store.** Opens (or creates) `scores.json` and the HMAC key
   `round.key` in the data directory.
3. **TLS.** Loads and checks the certificate, if configured.
4. **Listeners.** Opens the main socket and, optionally, the plain HTTP
   redirect socket. Ports below 1024 need `CAP_NET_BIND_SERVICE` only for
   this step.
5. **Hardening** (`internal/harden`). Applied to every thread of the Go
   runtime (`syscall.AllThreadsSyscall`), see [SECURITY.md](SECURITY.md).
6. **Serve** until SIGINT/SIGTERM, then shut down gracefully
   (`shutdownTimeout`). SIGHUP reloads the certificate.

### HTTP

* `net/http` with the Go 1.22 method-aware `ServeMux`; no third-party web
  framework. The only dependency is `golang.org/x/sys`.
* Strict timeouts (`readTimeout`, `writeTimeout`, `idleTimeout`) and a
  header size limit protect against slow-loris clients.
* **Static files** are embedded with `go:embed`. At start-up every asset is
  gzip-compressed once in memory and gets a strong ETag, so requests cost a
  map lookup. Fonts are cached for a week; everything else is `no-cache`
  and revalidated by ETag (a 304 costs one round trip), so a new version
  is picked up at once. `-static-dir` serves a
  directory from disk instead, for development.
* **Security headers** on every response: a strict Content Security Policy
  (no inline script or style, `connect-src 'self'`, `object-src 'none'`,
  `base-uri 'none'`, configurable `frame-ancestors`), `X-Content-Type-Options`,
  `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy`,
  `Permissions-Policy`, `X-Frame-Options` (unless frame ancestors are
  configured) and HSTS over HTTPS.
* **TLS**: TLS 1.2 or newer, modern AEAD cipher suites, X25519MLKEM768 (post-quantum hybrid), X25519
  and P-256 key exchange. The
  certificate lives in a `CertHolder` used by `GetCertificate`; it is
  reloaded on SIGHUP and when the files' modification time changes
  (`tls.reloadInterval`). A broken new certificate is logged and the old one
  keeps working.
* **Redirect listener** (`tls.redirectPort`): answers
  `/.well-known/acme-challenge/` from `tls.acmeWebroot` (for certbot's webroot
  mode) and redirects everything else to HTTPS (301).

### API

| Method and path | Purpose |
|-----------------|---------|
| `GET /healthz` | liveness probe, `ok` |
| `GET /api/config` | game options for the client (title, defaults, levels, version) |
| `GET /api/scores?difficulty=D&limit=N` | one Top list; `difficulty=all` merges all six |
| `GET /api/scores/tables` | all lists at once |
| `POST /api/round` | starts a round, returns a single-use token |
| `POST /api/scores` | submits a finished round |

Details and examples are in [USAGE.md](USAGE.md#http-api).

### High scores and cheating

A browser game cannot prove a score is honest: the player controls the
client. The server therefore aims to make casual cheating (editing a request
in the developer tools, replaying requests, scripting thousands of
submissions) pointless while keeping the format simple.

* `POST /api/round` returns a token: `base64(difficulty, level, issue time,
  random nonce) + HMAC-SHA256` with a key that never leaves the data
  directory. It is not stored server-side.
* `POST /api/scores` must present a valid, unexpired token (`maxRound`) for
  the same difficulty. Every nonce is accepted once (the store remembers
  the nonces of live tokens), so a submission cannot be replayed.
* Plausibility: the round must have lasted at least `minRound`, the score
  must be below `5000 + pointsPerSecond × duration`, and the sector, kill
  count and accuracy must be in range.
* Names are normalised (spaces trimmed and collapsed) and must be 1–16
  letters, digits, spaces, `-`, `_` or `.`; anything else is rejected.
* Writes need `Content-Type: application/json`, a same-origin `Origin` /
  `Sec-Fetch-Site`, a body under 4 KiB, and they are rate limited per client
  address (token bucket; `X-Forwarded-For` is only trusted from
  `trustedProxies`).
* The store keeps the top `perTable` entries per difficulty and writes
  `scores.json` atomically (temporary file, fsync, rename), so a crash never
  leaves a half-written file.

## Client

The client is about 200 KB of plain JavaScript (60 KB gzipped) plus the
bundled fonts. It loads no third-party code, no images (except the favicon)
and no audio files: models, skies, music and sounds are all generated.

| Module | Responsibility |
|--------|----------------|
| `main.js` | controller: boot, screens (title, sectors, Top 10, settings, help, pause, cards), fixed-step loop, camera, HUD, event → sound/effect mapping, attract mode, menu navigation |
| `game.js` | the simulation: player, enemies and their AI, shells, collisions, power-ups, bosses, waves, scoring, debris and particles; emits events and never touches the DOM |
| `engine3d.js` | maths and the software 3D pipeline: camera, projection, near-plane clipping, depth-sorted polygon list |
| `models.js` | wireframe models built from primitives (box, prism, frustum, tube, cone, octahedron): tanks, raider, heavy, Goliath, missile, saucer, 13 obstacle kinds; shattering into debris |
| `render.js` | everything on screen: sky, celestial objects, horizon, ground grid, scene, weather, cockpit, HUD, radar, compass, effects, bloom |
| `levels.js` | the twelve sectors and the menu music |
| `difficulty.js` | the six difficulty settings |
| `themes.js` | per-sector palettes, global themes, custom colours |
| `audio.js` | Web Audio engine and synthesised sound effects |
| `music.js` | procedural composer and look-ahead sequencer |
| `input.js` | remappable keyboard, gamepads, touch stick and fire button |
| `settings.js` | settings and progress in `localStorage` |
| `api.js` | the JSON API client |
| `rng.js` | seeded random numbers (mulberry32): sectors, horizons and tunes are the same every time |

### Game loop

`requestAnimationFrame` drives the loop. The simulation advances in fixed
steps of 1/120 s (frame time is capped at 100 ms, so a stalled tab does
not fast-forward), which keeps enemy AI and collisions deterministic for a
given seed. Rendering then reads the state directly. The game emits events
(`fire`, `kill`, `explode`, `death`, `levelClear`, …) into a queue;
`main.js` drains it once per frame and turns the events into sounds,
rumble, flashes, screen cracks, pop-ups and banners. Because `game.js`
knows nothing about the browser, the Node tests run it headless, and the
title screen's attract mode is just a game in `demo` mode steered by a
simple bot (`demoInput`).

## The 3D engine

`engine3d.js` is a small software pipeline on top of Canvas 2D:

1. **World.** A flat torus of 1024 × 1024 metres (`WORLD`). Positions wrap
   (`wrapPos`), and every difference between two points is wrapped into
   ±512 (`wrap`), so the battlefield has no edge and enemies can always find
   you. Headings use `atan2(dx, dz)`: forward is `(sin a, cos a)`.
2. **Camera.** `toCam` moves a world point into camera space (wrapped
   difference, then rotation by the yaw), and `project` applies the
   perspective divide with a focal length taken from the field of view.
   Pitch, roll and shake are applied afterwards as a 2D transform of the
   canvas, which is cheap and good enough for the small angles involved
   (recoil, hits, the death roll).
3. **Meshes.** A model is a list of vertices and faces (`mesh`). Each face
   keeps its outline, so it can be drawn as a filled polygon with a glowing
   stroke. Builders (`box`, `prism`, `frustum`, `tube`, `cone`, `octa`)
   compose the models in `models.js`; `merge` joins parts.
4. **Frame list.** `FrameList.mesh` transforms every face of a placed mesh,
   culls faces behind the camera or beyond the fog distance, and clips the
   rest against the near plane (Sutherland–Hodgman), so a tank right in
   front of you is cut cleanly instead of exploding into stray lines.
   `FrameList.line` does the same for world-space segments (shells,
   sparks, missile trails).
5. **Draw.** Faces are sorted far to near (painter's algorithm) and filled
   with the background colour before stroking. That gives **hidden-line
   removal** for free: near faces cover far lines. The *see-through
   wireframes* setting skips the fill for the authentic 1980 look.
6. **Fog.** Colour and alpha fade with distance into the sky colour, so
   things appear gently at the edge of the view.

## Simulation

* **Player.** Tank-style movement: throttle and turn (or two treads), with
  acceleration, inertia and a top speed; reverse is slower. Collisions with
  obstacles and enemies push the tank back. The gun reloads in 0.55 s
  (0.2 s with rapid fire); shells fly 240 m.
* **Enemies.**
  * *Tanks* hunt via waypoints around the player, keep a preferred
    distance, and fire when the gun bears and they have line of sight
    (`lineOfSight` checks the obstacles). On Hard and above they lead their
    shots.
  * *Raiders* are fast hover tanks that close in, fire and swerve away.
  * *Heavies* are slow, take two hits and fire twin shells.
  * *Goliath* bosses fire spreads of three, have many hit points and a
    health bar; *Goliath Prime* is bigger, tougher and worth double.
  * All of them steer around obstacles with a short look-ahead probe,
    and after firing they swerve away for a moment (the `evade` state)
    before they hunt again, so they are harder to hit back.
* **Missiles** arrive from sector 3 on: fast, weaving, and hopping over
  obstacles. **Saucers** drift across, never shoot, and drop a power-up.
* **Waves.** A sector keeps up to `maxActive` fighters on the field until
  the quota is met; enemies beam in at a distance with a warning on the
  radar. Boss sectors bring the bosses in once 40 % of the quota is done.
* **Difficulty** scales enemy speed, turn rate, reaction time, accuracy,
  shell speed, sight range, numbers, missile frequency, boss health, your
  reload, the aim assist, the number of tanks and the score multiplier.
* **Effects as state.** Explosions shatter the model into its faces
  (`shatter`), which fly, spin and fall as debris; sparks, rings, flashes
  and dust puffs are simple particles. They live in the simulation, so
  they are paused with the game and reproducible in tests.

## Rendering and effects

`render.js` draws, in order:

1. **Sky**: a gradient per sector, stars, and a celestial object (sun with
   glow and bands, cratered moon, planet, ringed planet, eclipse with
   corona), plus aurora curtains and lightning in some sectors.
2. **Horizon panorama**: 720 samples of a seeded silhouette (mountains,
   mesas, craters, ice, volcano with an eruption, city skyline, spires,
   space station). It scrolls with the heading like the classic backdrop.
3. **Ground**: a perspective grid and dots that scroll with the movement,
   fading into the distance.
4. **Scene**: obstacles, enemies, shells, power-ups, debris and particles,
   via the frame list.
5. **Weather**: dust, snow, rain, ash and embers as screen-space particles
   that respond to your turning and speed.
6. **Cockpit**: the gun barrel with recoil and muzzle flash.
7. **Post effects**: bloom (the frame drawn into small offscreen canvases,
   blurred, and added back with `lighter` composition), cracked glass when
   you are hit, static and a reboot sequence on respawn, flashes.
8. **HUD**: reticle with target lock, edge arrows, radar with sweep and
   blips, compass tape, and DOM elements for score, lives and status.

Quality presets (`low`, `medium`, `high`) change the internal resolution,
the device-pixel-ratio cap, the bloom passes, and the particle counts.
*Auto* starts high and steps down after three seconds below 45 fps.
`prefers-reduced-motion` stops the menu animations; screen shake has its
own switch in the settings.

## Audio and music

* **Sound effects** (`audio.js`) are synthesised with Web Audio: noise
  bursts through filters for explosions, oscillators with pitch sweeps for
  the cannon, missiles and the saucer warble, and a continuous engine
  sound whose pitch follows your speed and turning. Effects are panned and
  attenuated by the source's bearing and distance.
* **Music** (`music.js`) is composed at run time. Each sector has a music
  descriptor (`bpm`, root note, scale, chord progression, style and seed),
  so every sector has its own tune, and it is the same tune every time.
  * A *style* defines the drum patterns (kick, snare, hat as 16-step
    strings), bass pattern, arpeggio, pad level, lead instrument, lead
    density and delay: `drive`, `march`, `ambient`, `arp`, `boss`,
    `synthwave`, `industrial` and `title`.
  * `compose` turns the descriptor into chords and a 128-step lead melody
    (a seeded walk over the scale that favours chord tones and resolves at
    phrase ends).
  * The scheduler looks ahead about 160 ms and places notes on the audio
    clock, so timing is sample-accurate even when frames drop. Drum fills
    mark every eighth bar.
  * The music fades out before switching tracks and ducks while the game
    is paused or you are destroyed.
* Audio starts on the first key, click or touch, as browsers require.

## Input

* **Keyboard**: every action has two remappable bindings (`settings.js`).
  Bindings are matched on `KeyboardEvent.code`, so they follow the
  physical key position on any keyboard layout.
* **Gamepads** (Gamepad API, polled every frame): sticks and D-pad drive,
  A/RB/RT fire, Y cycles the radar range, Start pauses. With *twin treads*
  each stick drives one tread. Hits and deaths rumble the pad.
* **Touch**: a floating virtual stick (it appears where the thumb lands)
  and a fire button, built with pointer events, with size and handedness
  settings. Phones vibrate on hits where supported.
* **Menus** use geometric focus: the arrow keys, D-pad or stick move to
  the nearest button in that direction, so every screen works without a
  mouse.

## Sectors

`levels.js` describes each sector as data: palette, horizon kind, weather,
ground style, celestial object, obstacle mix and density, enemy quota,
maximum active enemies, enemy mix, missile and saucer timers, bosses, a tip
and the music descriptor. Obstacles are placed from the sector's seed with a
clear area around the start. The difficulty factors are applied on top.

## Responsive layout

The view always fills the window. The camera keeps the horizontal field of
view in landscape and clamps it in portrait, so a phone held upright still
shows the battlefield. CSS media queries scale the HUD and menus for
landscape phones (short screens), portrait phones and tablets, and respect
the safe-area insets of notched screens. On touch devices the touch
controls appear, and the radar moves below the HUD in portrait.

## Arcade launcher integration

BZT ships a catalog entry for
[arcadelauncher](https://github.com/rom/arcadelauncher): the launcher starts
the binary on a private loopback port with its own data directory, reads
`/api/scores?difficulty=all` for its Hall of Fame, and learns from the
`POST /api/scores` that a game is over. Gamepads are read by the game
itself (`nativeGamepad`). See [ARCADE.md](ARCADE.md).

## Tests

* `go test ./...`: configuration precedence and validation, score tokens,
  plausibility and storage, the HTTP handlers and headers, and a sandbox
  test that applies the hardening in a child process.
* `node --test test/web/*.test.mjs`: the sectors and difficulties are
  consistent, a bot clears sector 1, boss gating, death, respawn and game
  over, shields, obstacle blocking, every sector × difficulty simulated for
  a while without errors, model and clipping sanity, a distinct song per
  sector, and the themes.
* `make test` runs both, after `gofmt` and `go vet`.
