# Installation

* [Requirements](#requirements)
* [Building](#building)
* [Quick install (systemd)](#quick-install-systemd)
* [Manual installation](#manual-installation)
* [TLS certificates](#tls-certificates)
* [Ports below 1024](#ports-below-1024)
* [Behind a reverse proxy](#behind-a-reverse-proxy)
* [SELinux and AppArmor](#selinux-and-apparmor)
* [Updating, backup, removal](#updating-backup-removal)
* [Troubleshooting](#troubleshooting)

## Requirements

* **To run:** Linux on x86-64 or arm64. Any distribution: the binary is
  static and needs no libraries. For the full sandbox, kernel 6.7 or newer
  (Landlock network rules; 6.12+ adds scopes); older kernels run with the
  layers they support. systemd 247+ for every option in the unit. Other
  operating systems that Go supports (macOS, BSD) can run the server, but
  without the Linux hardening.
* **To build:** Go 1.24 or newer and `make`. Node.js 20+ only for the
  client tests.
* **Players:** a current browser (Chrome, Edge, Firefox, Safari; desktop or
  mobile).

## Building

```bash
git clone https://github.com/rom/BZT.git
cd BZT
make build        # → bin/bzt
make test         # gofmt, go vet, Go and Node tests
./bin/bzt       # try it: http://localhost:8080/
```

`make dist` builds release archives for linux/amd64 and linux/arm64 in
`dist/`, each with the binary, docs, configuration examples, deployment
files and scripts. To build for another platform:
`GOOS=linux GOARCH=arm64 make build`.

## Quick install (systemd)

`scripts/install.sh` sets everything up the recommended way:

```bash
make build
sudo scripts/install.sh -c -e
```

* `-c` creates a self-signed certificate in `/etc/bzt/tls` (skip it if
  you will use Let's Encrypt or your own certificate),
* `-e` enables and starts the service,
* `-s` also builds and loads the SELinux policy, `-a` the AppArmor profile,
* `-b FILE` installs another binary (for example from `make dist`),
* `-u` uninstalls (keeps configuration and high scores).

It creates:

| Path | Purpose |
|------|---------|
| user and group `bzt` | system account without shell or home |
| `/usr/local/bin/bzt` | the server |
| `/etc/bzt/bzt.json` | configuration; never overwritten by re-running the script |
| `/etc/bzt/tls/` | `fullchain.pem`, `privkey.pem` (group `bzt`, key `0640`) |
| `/var/lib/bzt/` | high scores (`0700`, owned by `bzt`) |
| `/var/lib/bzt-acme/` | webroot for Let's Encrypt challenges |
| `/etc/systemd/system/bzt.service` | the hardened unit |
| `/etc/systemd/system/bzt-certs-reload.{path,service}` | reload on certificate change |
| `/usr/local/share/doc/bzt/` | this documentation |

The configuration it installs depends on whether a certificate exists:

* with a certificate: [`configs/bzt.json`](../configs/bzt.json), HTTPS
  on **8443**, plain HTTP on **8080** redirecting to it;
* without: [`configs/bzt-plain.json`](../configs/bzt-plain.json), plain
  HTTP on **8080**.

Then:

```bash
systemctl status bzt
journalctl -u bzt -f
systemd-analyze security bzt.service
```

To use the standard ports 80 and 443, see
[Ports below 1024](#ports-below-1024).

## Manual installation

The steps `install.sh` performs, for other init systems or containers:

```bash
sudo useradd --system --home-dir /var/lib/bzt --shell /usr/sbin/nologin bzt
sudo install -m 0755 bin/bzt /usr/local/bin/bzt
sudo install -d -m 0750 -g bzt /etc/bzt /etc/bzt/tls
sudo install -d -m 0700 -o bzt -g bzt /var/lib/bzt
sudo install -m 0640 -g bzt configs/bzt-plain.json /etc/bzt/bzt.json
sudo -u bzt bzt -config /etc/bzt/bzt.json -check-config
sudo -u bzt bzt -config /etc/bzt/bzt.json
```

Started as **root**, the server switches to `hardening.user` itself after
opening its ports, so it can bind ports 80 and 443 without any capability
tricks:

```bash
sudo bzt -port 443 -redirect-port 80 -user bzt -data-dir /var/lib/bzt \
     -tls-cert /etc/bzt/tls/fullchain.pem -tls-key /etc/bzt/tls/privkey.pem
```

### Containers

The binary is static, so it runs in a minimal image (even `scratch`). Run
it as a non-root user, give it a writable volume for the data directory
(`-data-dir /data`) and publish its port. The container runtime's default
seccomp profile may refuse some of the calls the built-in sandbox uses to
install itself; those layers are then logged as skipped and the runtime's
own confinement applies instead (`-strict-hardening` would refuse to
start).

## TLS certificates

The server serves HTTPS as soon as `tls.certFile` and `tls.keyFile` (or
`-tls-cert`/`-tls-key`) are set. Certificates are PEM files: the full chain
(server certificate first) and the private key (EC or RSA, PKCS#1, PKCS#8
or SEC 1). They are reloaded without a restart on `SIGHUP`
(`systemctl reload bzt`) and when the files change
(`tls.reloadInterval`, default 5 minutes).

### Self-signed (testing, LAN, closed networks)

```bash
scripts/gen-selfsigned.sh                          # ./certs, for localhost and this host
sudo scripts/gen-selfsigned.sh game.lan 192.168.1.10  # as root: /etc/bzt/tls
scripts/gen-selfsigned.sh -o certs -d 825 -t rsa game.lan
```

Browsers warn about self-signed certificates. To avoid the warning on
devices you control, create a small local certificate authority once with
`-c`, import its `ca.pem` into the browsers or devices, and sign every
certificate with it:

```bash
sudo scripts/gen-selfsigned.sh -c game.lan    # creates /etc/bzt/tls/ca.pem once
```

Options: `-o DIR` output directory, `-d DAYS` validity (default 397, the
maximum browsers accept), `-t ec|rsa` key type, `-c` local CA, `-f`
overwrite. Without names it covers `localhost`, the host name,
`127.0.0.1` and `::1`.

### Let's Encrypt

Needs a public DNS name that points to the server, port 80 reachable from
the internet, and `certbot` (`apt install certbot`, `dnf install certbot`).

```bash
sudo scripts/letsencrypt.sh -d game.example.com -m you@example.com
```

The script:

1. requests an ECDSA certificate named `bzt` with certbot,
2. installs a **deploy hook** (`/etc/letsencrypt/renewal-hooks/deploy/bzt.sh`)
   that copies each renewed certificate to `/etc/bzt/tls` with the right
   owner, mode and SELinux label, and reloads the server,
3. runs the hook once and prints the configuration to use.

Renewal runs automatically (certbot's systemd timer or cron job) and needs
no downtime.

Modes:

* **webroot** (default, `-w DIR`, default `/var/lib/bzt-acme`): certbot
  writes the challenge files, the game's plain HTTP listener
  (`tls.redirectPort` + `tls.acmeWebroot`) serves them. The server must
  already run with port 80 reaching its redirect listener. For the very
  first certificate you can start it on plain HTTP or use standalone mode.
* **standalone** (`-s`): certbot listens on port 80 itself; nothing else
  may use port 80 at that moment.
* `-t` uses the staging environment (for testing), `-n` is a dry run.

A typical first setup:

```bash
sudo scripts/install.sh                               # plain HTTP config
sudo scripts/letsencrypt.sh -s -d game.example.com -m you@example.com
sudoedit /etc/bzt/bzt.json                         # paste the printed "tls" block
sudo systemctl enable --now bzt bzt-certs-reload.path
```

## Ports below 1024

The unit runs the server as `bzt` without any capability, so by default
it can only use ports from 1024 up (8080, 8443). There are four ways to
serve on the standard ports 80 and 443; pick one.

**1. Port forwarding (recommended).** The server keeps its unprivileged
ports and the firewall forwards to them. With nftables:

```bash
sudo nft add table ip bzt
sudo nft add chain ip bzt prerouting '{ type nat hook prerouting priority dstnat; }'
sudo nft add rule ip bzt prerouting tcp dport 80 redirect to :8080
sudo nft add rule ip bzt prerouting tcp dport 443 redirect to :8443
```

(the same for `ip6`; with firewalld:
`firewall-cmd --add-forward-port=port=443:proto=tcp:toport=8443 --permanent`.)
Set `"publicPort": 443` in the `tls` section, so that the HTTP listener
redirects to `https://host/` and not to `https://host:8443/`.

**2. Grant the capability for start-up only.** In
`systemctl edit bzt.service`:

```ini
[Service]
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
AmbientCapabilities=CAP_NET_BIND_SERVICE
PrivateUsers=no
SocketBindAllow=tcp:80
SocketBindAllow=tcp:443
```

and set `"port": 443` and `"tls": {"redirectPort": 80, ...}`. The server
drops the capability as soon as its sockets are open, before it serves the
first request.

**3. Lower the unprivileged port range** for the whole host:
`sysctl net.ipv4.ip_unprivileged_port_start=80` (persist in
`/etc/sysctl.d/`). Simple, but it applies to every user.

**4. A reverse proxy** on 80/443 that forwards to the game (next section).

## Behind a reverse proxy

Let the proxy terminate TLS and forward to `127.0.0.1:8080`. Tell the game
which proxy to trust, so rate limits and logs see the real client address:

```json
{ "listen": "127.0.0.1", "port": 8080, "trustedProxies": ["127.0.0.1/32", "::1/128"] }
```

The proxy must pass the original `Host` header (the API compares it with the
browser's `Origin`) and set `X-Forwarded-For`.

nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Caddy:

```
game.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

To show the game inside another site's `<iframe>`, add that site to
`frameAncestors`. For the arcade launcher see [ARCADE.md](ARCADE.md).

## SELinux and AppArmor

On Fedora, RHEL and derivatives (SELinux enforcing):

```bash
sudo dnf install selinux-policy-devel policycoreutils-python-utils
sudo deploy/selinux/build.sh 8080 8443     # the ports you use
sudo systemctl restart bzt
ps -eZ | grep bzt                        # → system_u:system_r:bzt_t:s0
```

On Debian, Ubuntu and SUSE (AppArmor):

```bash
sudo install -m 0644 deploy/apparmor/usr.local.bin.bzt /etc/apparmor.d/
sudo apparmor_parser -r /etc/apparmor.d/usr.local.bin.bzt
sudo systemctl restart bzt
sudo aa-status | grep bzt
```

Both are optional; the service is confined by systemd and its own
sandbox either way. See [SECURITY.md](SECURITY.md).

## Updating, backup, removal

* **Update:** `git pull && make build && sudo scripts/install.sh && sudo systemctl restart bzt`.
  The configuration and the high scores are kept.
* **Backup:** `/var/lib/bzt/scores.json` (the lists) and
  `/var/lib/bzt/round.key` (the token key; without it, rounds running
  during a restore just cannot be submitted). `/etc/bzt` for the
  configuration and certificates.
* **Reset the high scores:** stop the service and delete
  `/var/lib/bzt/scores.json`.
* **Remove:** `sudo scripts/install.sh -u`, then delete `/etc/bzt`,
  `/var/lib/bzt` and the `bzt` user if you want everything gone.

## Troubleshooting

| Symptom | Cause and fix |
|---------|---------------|
| `bind: permission denied` | port below 1024 without privileges: see [Ports below 1024](#ports-below-1024); also check `SocketBindAllow` in the unit |
| `bind: address already in use` | another program uses the port: `ss -ltnp 'sport = :8080'` |
| `hardening layers skipped: landlock: …` | old kernel, Landlock not in the `lsm=` boot parameter, or an outer sandbox; harmless unless you set `strict` |
| `landlock: open …: permission denied` | the data, certificate or webroot directory is not readable by the service user |
| browser: "Your connection is not private" | self-signed certificate: use a local CA (`-c`) or Let's Encrypt |
| scores are not saved (HTTP 403) | the request's `Origin` does not match the `Host` the server sees: the reverse proxy must pass `Host` |
| scores rejected (HTTP 422) | the round token expired (`maxRound`) or the score failed the plausibility checks; see the server log |
| no sound | browsers allow audio only after the first click or key press; check the ♪ button and Settings → Sound |
| SELinux denials | `ausearch -m avc -c bzt`, and `restorecon -Rv /etc/bzt /var/lib/bzt /usr/local/bin/bzt` |
