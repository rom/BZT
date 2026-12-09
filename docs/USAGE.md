# Usage

* [Playing](#playing)
* [Running the server](#running-the-server)
* [Configuration](#configuration)
* [HTTP API](#http-api)
* [Logs and signals](#logs-and-signals)

## Playing

Open the server's address in a browser (`http://localhost:8080` with the
defaults). Pick a difficulty on the title screen and press **Start
battle**, or choose any unlocked sector under **Sectors**.

You look out of a tank's periscope at a wireframe battlefield. Every sector
has a quota of enemies to destroy. When the quota is met the sector is
cleared, a bonus is tallied and the next sector starts. When your last tank
is destroyed the game is over and your score goes to the Top 10, if it is
good enough.

* **Radar** (top centre) shows enemies as blips that glow when the sweep
  passes and fade afterwards. Bosses have bigger blips, missiles flash,
  saucers have their own colour, and power-ups are small diamonds. Enemies
  just beyond the range sit on the rim. Press **R** to cycle the range
  between 140, 220 and 320 metres.
* **Edge arrows** point at enemies outside the view. A red frame and the
  "enemy in range" warning mean someone is aiming at you.
* The **reticle** locks (turns red and closes in) when a target is in the
  line of fire. The gun needs about half a second to reload, so make each
  shot count: accuracy pays a bonus.
* **Obstacles** (cubes, pyramids, towers, crystals, ruins…) block shells
  from both sides. Use them as cover. Driving into one stops you.
* **Missiles** appear from sector 3 on. They come in fast, weave, and hop
  over obstacles. Shoot them or side-step at the last moment.
* **Saucers** drift by now and then and never shoot. Hit one and it drops a
  **power-up**: a shield (absorbs a hit, up to three), rapid fire (14
  seconds of fast reloads) or an extra tank. Drive through it to
  collect it.
* **Bosses**: Goliath guards Volcano Rim (sector 5), twin Goliaths guard
  Orbital Yard (sector 10), and Goliath Prime and two more Goliaths wait
  in The Core (sector 12). Bosses take several hits; a health bar appears
  at the top.
* The world wraps around: drive far enough in one direction and you come
  back from the other side.

### Scoring

| Target | Points |
|--------|-------:|
| Tank | 100 |
| Raider (fast hover tank) | 250 |
| Missile | 300 |
| Heavy (takes two hits) | 400 |
| Saucer | 500 |
| Goliath boss | 3000 (Prime: 6000) |
| Power-up (shield, rapid fire) | 50 |

When a sector is cleared you get a **sector bonus** of 500 × sector, an
**accuracy bonus** of 60 × sector for every full 10 % of shots that hit,
and a **time bonus** of 5 points for every second under three minutes.
Everything is multiplied by the difficulty's score factor (below).

### Difficulties

| Difficulty | Tanks | Score × | What changes |
|------------|------:|--------:|--------------|
| Super Easy | 6 | 0.5 | slow, short-sighted enemies that often miss, few missiles, a little aim assist, bosses with half health |
| Easy | 5 | 0.75 | enemies hesitate before shooting, slight aim assist |
| Normal | 4 | 1 | the intended balance |
| Hard | 3 | 1.5 | faster enemies that lead their shots, more at once |
| Super Hard | 3 | 2 | packs of enemies, frequent missiles |
| Insane | 2 | 3 | everything faster, more and more accurate; bosses with double health |

Each difficulty has its own Top 10.

### Sectors

| # | Sector | Quota | Enemies | Weather, sky | Music |
|--:|--------|------:|---------|--------------|-------|
| 1 | Training Grounds | 5 | tanks | clear night, moon | drive |
| 2 | Red Mesa | 7 | tanks, raiders | dust, setting sun | march |
| 3 | Lunar Sea | 8 | tanks, raiders, first missiles | craters, a planet in the sky | ambient |
| 4 | Glacier Pass | 9 | tanks, raiders | snow | arpeggio |
| 5 | Volcano Rim | 6 + boss | Goliath | ash, eruption | boss |
| 6 | Neon Metropolis | 10 | + heavies | city skyline | synthwave |
| 7 | Storm Front | 11 | mixed | rain, lightning | industrial |
| 8 | Crystal Fields | 12 | raider packs | aurora, moon | ambient |
| 9 | Sunken Ruins | 13 | mixed, two heavies | dust | march |
| 10 | Orbital Yard | 8 + 2 bosses | twin Goliaths | station, ringed planet | boss |
| 11 | Ash Wastes | 15 | mixed, two heavies | ash, ruined city | industrial |
| 12 | The Core | 12 + 3 bosses | two Goliaths, then Goliath Prime | embers, eclipse | boss |

Each sector unlocks once you reach it, on any difficulty. Starting from a
later sector is allowed; the Top 10 records the sector you got to.

### Controls

| Action | Keyboard (default) | Gamepad | Touch |
|--------|--------------------|---------|-------|
| Drive forward / back | W S, ↑ ↓ | left stick, D-pad | left virtual stick |
| Turn | A D, ← → | left or right stick, D-pad | left virtual stick |
| Fire | Space, Left Ctrl | A, RB, RT | **FIRE** button |
| Radar range | R | Y | |
| Pause | P, Esc | Start | ⏸ button |
| Music on/off | M | | ♪ button |

**Twin treads** (Settings → Controls): Q/Z drive the left tread forward and
back, E/C the right one, like the original two-stick arcade cabinet. On a
gamepad the two sticks control one tread each.

Every key can be rebound under Settings → Controls: click the binding, press
the new key (Esc cancels, Backspace clears). Menus work with the keyboard
(arrows, Enter, Esc) and with gamepads (D-pad or stick, A, B).

**Phones and tablets**: touch controls appear automatically. Landscape is
best; portrait works too, with the radar moved below the HUD. The virtual
stick is wherever your thumb lands in the left half; Settings lets you
change its size, swap sides (left-handed) and turn vibration off. Add the
page to your home screen to play full screen.

### Top 10

Each difficulty has its own table, kept by the server. When a game ends
with a score that makes the table, you are asked for a name (remembered for
next time). The Top 10 screen has a tab per difficulty.

### Settings

Settings are stored in the browser (`localStorage`), per device.

* **Controls**: control scheme (simple or twin treads), key bindings,
  touch controls (auto, on, off), touch size, left-handed layout,
  vibration.
* **Look**: theme (*Auto* uses each sector's own palette; *Vector*,
  *Amber*, *Arctic*, *Synthwave*, *Crimson*, *Mono* and *High contrast*
  restyle every sector), custom colours for lines, enemies, HUD and
  horizon, graphics quality (auto, low, medium, high), glow, field of
  view, see-through wireframes, gun barrel, scanlines, vignette, screen
  shake, frame rate counter.
* **Sound**: music, sound effects, master, music and effects volume.
* **Game**: default difficulty, sector tips, player name, full screen,
  reset progress, reset all settings.

The server sets the starting values (`defaultDifficulty`, `defaultTheme`,
`quality`, `music`, `sounds`); players can change them.

## Running the server

```bash
make build                 # → bin/bzt (static, client embedded)
./bin/bzt                # http://localhost:8080/
./bin/bzt -port 9000     # another port
./bin/bzt -h             # every option
```

The binary has no run-time dependencies: copy it anywhere and run it. It
creates its data directory (`./data` by default) for the high scores.

Common setups:

```bash
# HTTPS on 8443 with a self-signed certificate
scripts/gen-selfsigned.sh -o certs localhost
./bin/bzt -port 8443 -tls-cert certs/fullchain.pem -tls-key certs/privkey.pem

# HTTPS on 443, HTTP on 80 redirecting to it and answering ACME challenges
sudo ./bin/bzt -port 443 -redirect-port 80 -user bzt \
     -tls-cert /etc/bzt/tls/fullchain.pem -tls-key /etc/bzt/tls/privkey.pem \
     -acme-webroot /var/lib/bzt-acme -data-dir /var/lib/bzt

# behind a reverse proxy (nginx, Caddy, Traefik) on the same host
./bin/bzt -listen 127.0.0.1 -port 8080 -trusted-proxies 127.0.0.1/32,::1/128

# development: serve web/ from disk, all levels unlocked, debug log
make dev
```

For a permanent installation as a hardened service see
[INSTALL.md](INSTALL.md).

## Configuration

Every option can be given in four ways. Later sources override earlier ones:

1. the built-in **defaults**,
2. a **JSON file** given with `-config FILE` (or `BZT_CONFIG=FILE`),
3. **environment variables** `BZT_*`,
4. **command line flags**.

```bash
bzt -config /etc/bzt/bzt.json                  # file
BZT_PORT=9000 bzt -config /etc/bzt/bzt.json  # env overrides the file
bzt -config /etc/bzt/bzt.json -port 9001       # flag overrides both
bzt -config /etc/bzt/bzt.json -print-config    # show the result
bzt -config /etc/bzt/bzt.json -check-config    # validate and exit
```

Formats:

* durations: Go syntax, for example `500ms`, `10s`, `5m`, `1h30m`;
* booleans: `true`/`false` (also `1`/`0`); a bare flag such as
  `-unlock-all` means true, and `-landlock=false` turns an option off;
* lists (`trustedProxies`, `frameAncestors`): JSON arrays in the file,
  comma-separated in flags and environment variables.

In the JSON file, unknown fields are errors (typos do not go unnoticed),
and relative paths are resolved against the file's directory.
[`configs/bzt.json`](../configs/bzt.json) is a complete example for
HTTPS; [`configs/bzt-plain.json`](../configs/bzt-plain.json) a minimal
one for plain HTTP.

### Options

| Flag | JSON field | Environment | Default | Description |
|------|------------|-------------|---------|-------------|
| `-listen` | `listen` | `BZT_LISTEN` |  | address to listen on (empty = all interfaces) |
| `-port` | `port` | `BZT_PORT` | `8080` | TCP port (HTTP, or HTTPS when a certificate is configured) |
| `-data-dir` | `dataDir` | `BZT_DATA_DIR` | `data` | directory for the high scores |
| `-static-dir` | `staticDir` | `BZT_STATIC_DIR` |  | serve the web client from this directory instead of the embedded copy |
| `-log-level` | `logLevel` | `BZT_LOG_LEVEL` | `info` | debug, info, warn or error |
| `-log-format` | `logFormat` | `BZT_LOG_FORMAT` | `text` | text or json |
| `-access-log` | `accessLog` | `BZT_ACCESS_LOG` | `false` | log every HTTP request |
| `-trusted-proxies` | `trustedProxies` | `BZT_TRUSTED_PROXIES` |  | comma separated CIDRs whose X-Forwarded-* headers are trusted |
| `-frame-ancestors` | `frameAncestors` | `BZT_FRAME_ANCESTORS` |  | comma separated origins allowed to embed the game in a frame |
| `-read-timeout` | `readTimeout` | `BZT_READ_TIMEOUT` | `10s` | HTTP read timeout |
| `-write-timeout` | `writeTimeout` | `BZT_WRITE_TIMEOUT` | `30s` | HTTP write timeout |
| `-idle-timeout` | `idleTimeout` | `BZT_IDLE_TIMEOUT` | `2m0s` | HTTP keep-alive idle timeout |
| `-shutdown-timeout` | `shutdownTimeout` | `BZT_SHUTDOWN_TIMEOUT` | `10s` | grace period for open requests on shutdown |
| `-max-header-bytes` | `maxHeaderBytes` | `BZT_MAX_HEADER_BYTES` | `16384` | maximum size of request headers |
| `-tls-cert` | `tls.certFile` | `BZT_TLS_CERT` |  | PEM certificate (chain) file; enables HTTPS |
| `-tls-key` | `tls.keyFile` | `BZT_TLS_KEY` |  | PEM private key file |
| `-redirect-port` | `tls.redirectPort` | `BZT_REDIRECT_PORT` | `0` | plain HTTP port that redirects to HTTPS and answers ACME challenges (0 = off) |
| `-public-port` | `tls.publicPort` | `BZT_PUBLIC_PORT` | `0` | HTTPS port clients use, for redirects, when port forwarding maps it to port (0 = port) |
| `-acme-webroot` | `tls.acmeWebroot` | `BZT_ACME_WEBROOT` |  | directory with .well-known/acme-challenge/ (certbot --webroot) |
| `-hsts` | `tls.hsts` | `BZT_HSTS` | `true` | send Strict-Transport-Security over HTTPS |
| `-tls-reload-interval` | `tls.reloadInterval` | `BZT_TLS_RELOAD_INTERVAL` | `5m0s` | how often to check the certificate files for changes (0 = only on SIGHUP) |
| `-user` | `hardening.user` | `BZT_USER` |  | when started as root: user to switch to after binding |
| `-group` | `hardening.group` | `BZT_GROUP` |  | when started as root: group to switch to (default: the user's group) |
| `-no-new-privs` | `hardening.noNewPrivs` | `BZT_NO_NEW_PRIVS` | `true` | set PR_SET_NO_NEW_PRIVS |
| `-drop-caps` | `hardening.dropCapabilities` | `BZT_DROP_CAPS` | `true` | drop all Linux capabilities after binding |
| `-landlock` | `hardening.landlock` | `BZT_LANDLOCK` | `true` | confine file system and network access with Landlock |
| `-seccomp` | `hardening.seccomp` | `BZT_SECCOMP` | `true` | install the seccomp system call filter |
| `-strict-hardening` | `hardening.strict` | `BZT_STRICT_HARDENING` | `false` | refuse to start if a hardening layer is unavailable |
| `-max-file-size` | `hardening.maxFileSize` | `BZT_MAX_FILE_SIZE` | `67108864` | RLIMIT_FSIZE in bytes (0 = unchanged) |
| `-scores-per-table` | `scores.perTable` | `BZT_SCORES_PER_TABLE` | `10` | entries kept per difficulty |
| `-min-round` | `scores.minRound` | `BZT_MIN_ROUND` | `3s` | shortest accepted round |
| `-max-round` | `scores.maxRound` | `BZT_MAX_ROUND` | `6h0m0s` | how long a round token stays valid |
| `-points-per-second` | `scores.pointsPerSecond` | `BZT_POINTS_PER_SECOND` | `800` | plausibility bound for scores |
| `-rate-limit` | `rateLimit.perMinute` | `BZT_RATE_LIMIT` | `30` | API writes per minute and client address |
| `-rate-burst` | `rateLimit.burst` | `BZT_RATE_BURST` | `10` | burst size of the rate limit |
| `-title` | `game.title` | `BZT_TITLE` | `BZT: Vector Tank Assault` | title shown in the browser |
| `-default-difficulty` | `game.defaultDifficulty` | `BZT_DEFAULT_DIFFICULTY` | `normal` | super-easy, easy, normal, hard, super-hard, insane |
| `-default-theme` | `game.defaultTheme` | `BZT_DEFAULT_THEME` | `auto` | auto, vector, amber, arctic, synthwave, crimson, mono, contrast |
| `-quality` | `game.quality` | `BZT_QUALITY` | `auto` | default graphics quality: auto, low, medium, high |
| `-attract-mode` | `game.attractMode` | `BZT_ATTRACT_MODE` | `true` | animated battle behind the title screen |
| `-unlock-all` | `game.unlockAll` | `BZT_UNLOCK_ALL` | `false` | make every level selectable from the start |
| `-music` | `game.music` | `BZT_MUSIC` | `true` | background music on by default |
| `-sounds` | `game.sounds` | `BZT_SOUNDS` | `true` | sound effects on by default |

Action flags (command line only):

| Flag | Effect |
|------|--------|
| `-config FILE` | read the JSON configuration file (also `BZT_CONFIG`) |
| `-check-config` | validate the configuration (including the certificate and the data directory) and exit |
| `-print-config` | print the effective configuration as JSON and exit |
| `-version` | print the version and exit |
| `-h` | list all options |

Notes on some options:

* **`trustedProxies`**: only requests from these networks may set the
  client address with `X-Forwarded-For` (used for the rate limit and the
  log). Set it when a reverse proxy or the arcade launcher is in front;
  leave it empty otherwise.
* **`frameAncestors`**: origins that may show the game in an `<iframe>`, for
  example `https://arcade.example.com`. The default allows only the game's
  own origin.
* **`hardening.*`**: see [SECURITY.md](SECURITY.md). All layers are on by
  default. `user`/`group` only matter when the server is started as root.
* **`scores.minRound`, `scores.pointsPerSecond`**: the plausibility checks
  for submitted scores. The defaults suit the game; raise
  `pointsPerSecond` only if you change the scoring.

## HTTP API

All responses are JSON. Write requests (`POST`) must send
`Content-Type: application/json`, come from the game's own origin, stay
under 4 KiB and are rate limited per client (`rateLimit`). Errors look like
`{"error": "unknown difficulty"}`.

### `GET /healthz`

`200 ok` while the server runs. For load balancers, systemd and the arcade
launcher.

### `GET /api/config`

The options the client needs:

```json
{"title":"BZT: Vector Tank Assault","version":"1.0.0","levels":12,"perTable":10,
 "difficulties":["super-easy","easy","normal","hard","super-hard","insane"],
 "defaultDifficulty":"normal","defaultTheme":"auto","quality":"auto",
 "attractMode":true,"unlockAll":false,"music":true,"sounds":true}
```

### `GET /api/scores?difficulty=D&limit=N`

One Top list. `D` is a difficulty, or `all` for every difficulty merged and
sorted by score; `limit` cuts the list (default: `perTable`, with `all`
six times that).

```json
{"difficulty":"insane","scores":[
  {"name":"Hero","score":191500,"level":12,"difficulty":"insane",
   "kills":143,"accuracy":71,"completed":true,"date":"2026-12-09T14:41:31Z"}]}
```

### `GET /api/scores/tables`

All lists at once: `{"difficulties":[...],"tables":{"easy":[...],...}}`.

### `POST /api/round`

Called by the client when a round starts.

```json
→ {"difficulty":"normal","level":1}
← {"token":"…"}
```

### `POST /api/scores`

Called when a round ends.

```json
→ {"name":"Ada","score":12345,"level":7,"difficulty":"normal",
   "kills":38,"accuracy":64,"completed":false,"token":"…"}
← 201 {"accepted":true,"rank":3,"difficulty":"normal","scores":[…]}
```

`rank` is the 1-based position, or 0 with status 200 when the score did not
make the list. `completed` (the player cleared sector 12) is left out
when false. A missing, reused, expired or foreign token, or an
implausible score, is answered with `422`; a bad name or difficulty with
`400`; too many requests with `429`.

## Logs and signals

The server logs to standard error, as text or JSON (`logFormat`), at
`logLevel`. `accessLog` adds one line per request. Start-up logs the
effective listeners, the certificate and every hardening layer applied or
skipped.

| Signal | Effect |
|--------|--------|
| `SIGHUP` | reload the TLS certificate and key (no connections are dropped) |
| `SIGINT`, `SIGTERM` | graceful shutdown: stop accepting, finish open requests (`shutdownTimeout`) |

The exit code is `0` after a normal shutdown and `1` on any error (bad
option or configuration, port in use, unreadable certificate, a hardening
layer missing with `strict`); the reason is printed on standard error.
