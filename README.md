# BZT: Vector Tank Assault

A first-person tank battle in glowing vector wireframe, inspired by the
classic 1980 arcade tank games. Drive across twelve sectors, from a
moonlit training ground to a volcano rim, a neon city, a storm front and
the Core. Watch the radar, duck behind obstacles, shoot down weaving
missiles, and take on the Goliath bosses.

The game runs in any modern browser, on desktop, tablet or phone. One
static, hardened **Go** binary serves it and keeps the Top 10.

![Neon Metropolis](docs/images/neon-metropolis.webp)

| | |
|---|---|
| ![Title screen with attract mode](docs/images/title.webp) | ![Goliath boss at Volcano Rim](docs/images/boss-goliath.webp) |
| *Title screen, with a live battle behind it* | *Goliath guards Volcano Rim* |
| ![Explosion at Red Mesa](docs/images/red-mesa-explosion.webp) | ![Snow at Glacier Pass](docs/images/glacier-pass.webp) |
| *Tanks shatter into their faces* | *Glacier Pass: snow, ice ridges, radar sweep* |
| ![Cracked periscope after a hit](docs/images/cracked-glass.webp) | ![Sector select](docs/images/sectors.webp) |
| *Hit: the periscope glass cracks* | *Twelve sectors* |
| ![Settings](docs/images/settings.webp) | ![Top 10](docs/images/top10.webp) |
| *Remappable keys, themes, colours, quality* | *A Top 10 for every difficulty* |

<p align="center">
  <img src="docs/images/phone-landscape.webp" alt="Phone, landscape, with touch controls" height="300">
  &nbsp;
  <img src="docs/images/phone-portrait.webp" alt="Phone, portrait" height="300">
</p>
<p align="center"><em>Phones and tablets: virtual stick and fire button, landscape or portrait</em></p>

## Features

* **Real 3D in vector style**: a small software engine (perspective
  projection, near-plane clipping, depth sorting, hidden-line removal) on
  Canvas 2D, with bloom glow, fog, scrolling horizon panoramas, suns, moons,
  ringed planets, an eclipse, aurora, lightning, rain, snow, ash and embers.
* **12 sectors**, each with its own landscape, palette, weather, obstacles,
  enemy mix and **its own procedurally composed music**. Three boss
  sectors.
* **Enemies with tactics**: tanks that flank and lead their shots, fast
  raiders, armoured heavies, weaving missiles that hop over obstacles,
  saucers that drop power-ups (shield, rapid fire, extra tank), and the
  Goliath bosses.
* **Six difficulties**: Super Easy, Easy, Normal, Hard, Super Hard,
  Insane, each with its own **Top 10**.
* **Animations and effects**: explosions that shatter models into
  tumbling faces, sparks, shock rings, camera shake and recoil, cracked
  glass and static when you are hit, a drop-in at the start of each sector,
  a death roll, tallied bonuses.
* **Synthesised sound**: cannon, explosions, missiles, an engine that
  follows your speed, positional panning. No audio files.
* **Settings**: remappable keys (two per action), simple or twin-tread
  controls, gamepads with rumble, touch controls (size, left-handed),
  seven themes plus custom colours, quality presets with automatic
  downgrade, glow, field of view, see-through wireframes, scanlines,
  volumes.
* **English and Swedish**: follows the browser, or pick a flag in the top
  right corner.
* **Responsive**: desktop, tablets and phones in landscape or portrait,
  notch-safe, installable as a web app.
* **Go server**: one static binary with the client embedded; configure it
  with flags, `BZT_*` environment variables or a JSON file (port, TLS, data
  directory, defaults, limits and more).
* **Hardened**: Landlock, seccomp, dropped capabilities, `no_new_privs`,
  rlimits, a locked-down systemd unit, SELinux and AppArmor policies, strict
  CSP, signed round tokens and plausibility checks for scores.
* **TLS**: scripts for self-signed and Let's Encrypt certificates, hot
  reload, HTTP→HTTPS redirect with ACME webroot.
* **Arcade ready**: drops straight into
  [arcadelauncher](https://github.com/rom/arcadelauncher).

## Quick start

Needs Go 1.24+ and `make`.

```bash
make build
./bin/bzt
```

Then open <http://localhost:8080>. Other ports and options:

```bash
./bin/bzt -port 9000
./bin/bzt -h
```

HTTPS with a self-signed certificate:

```bash
scripts/gen-selfsigned.sh -o certs localhost
./bin/bzt -port 8443 -tls-cert certs/fullchain.pem -tls-key certs/privkey.pem
```

Install as a hardened systemd service (as root):

```bash
make build && sudo scripts/install.sh
```

## How to play

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Drive / turn | W A S D or arrows | left stick, D-pad | virtual stick |
| Fire | Space | A, RB, RT | FIRE button |
| Radar range | R | Y | |
| Pause | P or Esc | Start | ⏸ |

Destroy the sector's quota of enemies to advance. Use obstacles as cover,
keep an eye on the radar, and shoot saucers for power-ups. Full rules,
scoring and the sector list are in [docs/USAGE.md](docs/USAGE.md).

## Documentation

* [docs/USAGE.md](docs/USAGE.md): playing, controls, settings, every
  configuration option, the HTTP API
* [docs/INSTALL.md](docs/INSTALL.md): building, systemd, TLS certificates
  (self-signed and Let's Encrypt), reverse proxies, SELinux and AppArmor
* [docs/DESIGN.md](docs/DESIGN.md): architecture, the 3D engine,
  simulation, rendering, audio and music, input
* [docs/SECURITY.md](docs/SECURITY.md): the hardening layers in detail
* [docs/ARCADE.md](docs/ARCADE.md): running BZT in the arcade launcher

## Development

```bash
make dev    # serve web/ from disk, all sectors unlocked, debug log
make test   # gofmt, go vet, Go tests, Node tests for the game logic
make help   # all targets
```

## Licence

GPL-3.0, see [LICENSE](LICENSE). The bundled fonts (Orbitron, Inter) are
under the SIL Open Font License; see `web/fonts/`.
