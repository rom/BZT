#!/usr/bin/env bash
# Installs BZT as a hardened systemd service.
#
# Usage: sudo scripts/install.sh [-b BINARY] [-e] [-s] [-a] [-c] [-u] [-h]
#   -b BINARY  binary to install (default bin/bzt; run "make build" first)
#   -e         enable and start the service (and the certificate watcher)
#   -s         build and load the SELinux policy (needs selinux-policy-devel)
#   -a         install and load the AppArmor profile
#   -c         generate a self-signed certificate in /etc/bzt/tls if none
#              exists (the TLS configuration is then installed)
#   -u         uninstall (keeps /var/lib/bzt, the high scores, and
#              /etc/bzt; remove those by hand to delete everything)
#
# What is installed:
#   /usr/local/bin/bzt                    the server (static binary)
#   /etc/bzt/bzt.json                   configuration (never overwritten)
#   /etc/bzt/tls/                         certificates (scripts/gen-selfsigned.sh,
#                                           scripts/letsencrypt.sh)
#   /etc/systemd/system/bzt.service       the hardened unit
#   /etc/systemd/system/bzt-certs-reload.{path,service}
#   /var/lib/bzt                          high scores (StateDirectory)
#   /var/lib/bzt-acme                     ACME HTTP-01 webroot
#   /usr/local/share/doc/bzt              documentation
set -euo pipefail

here=$(cd "$(dirname "$0")/.." && pwd)
bin=$here/bin/bzt enable=0 selinux=0 apparmor=0 selfsigned=0 uninstall=0
while getopts "b:esacuh" o; do
  case "$o" in
    b) bin=$OPTARG ;;
    e) enable=1 ;;
    s) selinux=1 ;;
    a) apparmor=1 ;;
    c) selfsigned=1 ;;
    u) uninstall=1 ;;
    *) sed -n '2,23p' "$0"; exit 1 ;;
  esac
done
[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo $0)" >&2; exit 1; }
have_systemd=0; [ -d /run/systemd/system ] && have_systemd=1

if [ "$uninstall" = 1 ]; then
  if [ "$have_systemd" = 1 ]; then
    systemctl disable --now bzt.service bzt-certs-reload.path 2>/dev/null || true
  fi
  rm -f /etc/systemd/system/bzt.service /etc/systemd/system/bzt-certs-reload.path \
        /etc/systemd/system/bzt-certs-reload.service /usr/local/bin/bzt \
        /etc/letsencrypt/renewal-hooks/deploy/bzt.sh
  rm -rf /usr/local/share/doc/bzt
  [ "$have_systemd" = 1 ] && systemctl daemon-reload
  if command -v semodule >/dev/null && semodule -l 2>/dev/null | grep -qw bzt; then
    semodule -r bzt || true
  fi
  if [ -f /etc/apparmor.d/usr.local.bin.bzt ]; then
    apparmor_parser -R /etc/apparmor.d/usr.local.bin.bzt 2>/dev/null || true
    rm -f /etc/apparmor.d/usr.local.bin.bzt
  fi
  echo "BZT removed. Kept: /etc/bzt (configuration, certificates), /var/lib/bzt (high scores)."
  exit 0
fi

[ -x "$bin" ] || { echo "$bin not found: run 'make build' first or pass -b" >&2; exit 1; }
"$bin" -version

# 1. the service account: no shell, no home, no login
if ! getent group bzt >/dev/null; then groupadd --system bzt; fi
if ! getent passwd bzt >/dev/null; then
  useradd --system --gid bzt --home-dir /var/lib/bzt --no-create-home \
          --shell /usr/sbin/nologin --comment "BZT" bzt
fi

# 2. files
install -D -m 0755 -o root -g root "$bin" /usr/local/bin/bzt
install -d -m 0750 -o root -g bzt /etc/bzt
install -d -m 0750 -o root -g bzt /etc/bzt/tls
install -d -m 0700 -o bzt -g bzt /var/lib/bzt
install -d -m 0755 -o root -g root /var/lib/bzt-acme

if [ "$selfsigned" = 1 ] && [ ! -f /etc/bzt/tls/fullchain.pem ]; then
  "$here/scripts/gen-selfsigned.sh" -o /etc/bzt/tls "$(hostname -f 2>/dev/null || hostname)" localhost
fi
if [ -f /etc/bzt/tls/privkey.pem ]; then
  chown root:bzt /etc/bzt/tls/privkey.pem /etc/bzt/tls/fullchain.pem
  chmod 0640 /etc/bzt/tls/privkey.pem
  chmod 0644 /etc/bzt/tls/fullchain.pem
fi

if [ ! -f /etc/bzt/bzt.json ]; then
  if [ -f /etc/bzt/tls/fullchain.pem ]; then
    src=$here/configs/bzt.json      # HTTPS on 8443, redirect + ACME on 8080
  else
    src=$here/configs/bzt-plain.json # plain HTTP on 8080
  fi
  install -m 0640 -o root -g bzt "$src" /etc/bzt/bzt.json
  echo "installed /etc/bzt/bzt.json (from $(basename "$src"))"
else
  echo "keeping existing /etc/bzt/bzt.json"
fi

install -d -m 0755 /usr/local/share/doc/bzt
install -m 0644 "$here"/docs/*.md "$here/README.md" "$here/LICENSE" /usr/local/share/doc/bzt/
install -m 0644 "$here/configs/bzt.json" /usr/local/share/doc/bzt/bzt.json.example

# 3. systemd
if [ "$have_systemd" = 1 ]; then
  install -m 0644 "$here"/deploy/systemd/bzt.service \
                  "$here"/deploy/systemd/bzt-certs-reload.path \
                  "$here"/deploy/systemd/bzt-certs-reload.service /etc/systemd/system/
  systemctl daemon-reload
fi

# 4. mandatory access control (optional)
if [ "$selinux" = 1 ]; then
  (cd "$here/deploy/selinux" && ./build.sh)
fi
if [ "$apparmor" = 1 ]; then
  install -m 0644 "$here/deploy/apparmor/usr.local.bin.bzt" /etc/apparmor.d/
  apparmor_parser -r /etc/apparmor.d/usr.local.bin.bzt
fi

# 5. check and start
runuser -u bzt -- /usr/local/bin/bzt -config /etc/bzt/bzt.json -check-config
if [ "$enable" = 1 ] && [ "$have_systemd" = 1 ]; then
  systemctl enable --now bzt.service
  [ -f /etc/bzt/tls/fullchain.pem ] && systemctl enable --now bzt-certs-reload.path
  systemctl --no-pager status bzt.service | head -5 || true
else
  echo "start with: systemctl enable --now bzt.service"
fi
echo "Done. Check the sandbox with: systemd-analyze security bzt.service"
