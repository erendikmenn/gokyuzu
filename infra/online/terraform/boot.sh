#!/bin/bash
# A new machine becomes the room server. Nothing on it is kept: program, certificate and measurements are in the bucket.
set -euxo pipefail
export AWS_REGION=${region} AWS_DEFAULT_REGION=${region} HOME=/root
# (a machine a few seconds old has no rights yet, and no line while its address changes)
try() { local i; for i in $(seq 30); do "$@" && return 0; sleep 10; done; return 1; }
M=http://169.254.169.254/latest
{ T=$(try curl -sf -m 5 -X PUT $M/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 3600') && ID=$(try curl -sf -m 5 -H "X-aws-ec2-metadata-token: $T" $M/meta-data/instance-id); } || { shutdown -h now; exit 1; }      # (it does not know which machine it is: one that is off is replaced)
# (something out there was not to be had: the next machine tries again, ten minutes later)
trap '[ $? = 0 ] || { sleep 600; until aws autoscaling set-instance-health --health-status Unhealthy --instance-id "$ID"; do sleep 60; done; }' EXIT
try aws ec2 associate-address --allocation-id ${address} --instance-id "$ID" --allow-reassociation
try aws s3api list-objects-v2 --bucket "${bucket}" --max-keys 1 >/dev/null

# (the image's own packages stay those of its day otherwise, security updates too)
echo latest > /etc/dnf/vars/releasever
try dnf -y install nodejs22 dnf-automatic
sed -i 's/^apply_updates.*/apply_updates = yes/; s/^upgrade_type.*/upgrade_type = security/' /etc/dnf/automatic.conf
systemctl enable --now dnf-automatic.timer

# (no program reaches into another of its own user: some that root starts as `online` may ask for the machine's AWS rights)
echo kernel.yama.ptrace_scope=2 > /etc/sysctl.d/99-ptrace.conf; sysctl -p /etc/sysctl.d/99-ptrace.conf
useradd --system --home /var/lib/online --create-home online
useradd --system --home /var/lib/caddy --create-home caddy
install -d -o online -g online -m 700 /var/lib/online/log /var/lib/online/geo
install -d /opt/online

V=${caddy}; cd /tmp
try curl -sfLO --connect-timeout 10 -m 120 "https://github.com/caddyserver/caddy/releases/download/v$V/caddy_$${V}_linux_amd64.tar.gz"
echo "${caddy_sha512}  caddy_$${V}_linux_amd64.tar.gz" | sha512sum -c -
tar xzf "caddy_$${V}_linux_amd64.tar.gz" -C /usr/local/bin caddy; rm -f caddy_*
try aws s3 sync "s3://${bucket}/certificate/" /var/lib/caddy/ --only-show-errors; chown -R caddy:caddy /var/lib/caddy
try aws s3 sync "s3://${bucket}/logs/days/" /var/lib/online/log/ --only-show-errors;
# (a day that is broken in the store: what can be read of it goes on, and it is told. The days this machine may write over are put aside whole)
for F in /var/lib/online/log/*.gz; do
  [ -e "$F" ] || continue
  gunzip -f "$F" || [ ! -e "$F" ] && continue      # (with something behind its end it is unpacked and complained about)
  { gzip -dc "$F" || true; echo; } > "$${F%.gz}"      # (what is written next starts a line of its own)
  case $F in *$(date -u +%F)* | *$(date -u -d yesterday +%F)*) try aws s3 cp "$F" "s3://${bucket}/logs/journal/unread-$(date -u +%H%M%S)-$(basename "$F")" --only-show-errors || true;; esac
  rm -f "$F"; aws cloudwatch put-metric-data --namespace ${namespace} --metric-name Trouble --value 1 || true
done
# (not there yet is one thing, not to be had just now another: a new file would be written over the history)
N=$(try aws s3api list-objects-v2 --bucket "${bucket}" --prefix logs/summary.jsonl --no-paginate --query KeyCount --output text)      # (paged, the CLI says None)
if [ "$N" != 0 ]; then try aws s3 cp "s3://${bucket}/logs/summary.jsonl" /var/lib/online/log/ --only-show-errors; fi
chown -R online:online /var/lib/online

mkdir -p /etc/caddy; cat > /etc/caddy/Caddyfile <<'C'
{
  admin off
  servers {
    protocols h1 h2
  }
  # (its errors hold the visitors' addresses)
  log {
    exclude http.log.error http.handlers.reverse_proxy
  }
}
${host} {
  header -Server
  reverse_proxy 127.0.0.1:8080 {
    header_up X-Forwarded-For {remote_host}
  }
}
C
HOME=/var/lib/caddy caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile; chown -R caddy:caddy /var/lib/caddy
cat > /etc/online.env <<'C'
PORT=8080
ORIGINS=${origins}
LOG_DIR=/var/lib/online/log
GEO_CITY=/var/lib/online/geo/city.mmdb
GEO_ASN=/var/lib/online/geo/asn.mmdb
ROOMS=${rooms}
OPEN=${open}
AUTH_ISSUER=${issuer}
AUTH_CLIENT=${client}
C

cat > /etc/systemd/system/online.service <<'C'
[Unit]
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=0
[Service]
User=online
EnvironmentFile=/etc/online.env
ExecStart=/usr/bin/node-22 /opt/online/server.mjs
Restart=always
RestartSec=1
LimitNOFILE=65536
NoNewPrivileges=yes
IPAddressDeny=169.254.169.254
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=/var/lib/online
[Install]
WantedBy=multi-user.target
C
cat > /etc/systemd/system/caddy.service <<'C'
[Unit]
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=0
[Service]
User=caddy
Environment=XDG_DATA_HOME=/var/lib/caddy XDG_CONFIG_HOME=/var/lib/caddy
ExecStart=/usr/local/bin/caddy run --config /etc/caddy/Caddyfile
Restart=always
RestartSec=2
LimitNOFILE=65536
AmbientCapabilities=CAP_NET_BIND_SERVICE
NoNewPrivileges=yes
IPAddressDeny=169.254.169.254
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=/var/lib/caddy
[Install]
WantedBy=multi-user.target
C

# The newest program: here at the start, and by tools/online/deploy.sh.
cat > /usr/local/bin/online-update <<'C'
#!/bin/bash
set -euo pipefail
export AWS_REGION=${region} AWS_DEFAULT_REGION=${region}
exec 9> /run/online-update.lock; flock 9
cd /opt/online
for i in 1 2 3 4 5; do aws s3 cp "s3://${bucket}/releases/server.mjs" server.new --only-show-errors && break; [ $i != 5 ] || exit 1; sleep 5; done
/usr/bin/node-22 --check --input-type=module < server.new
[ ! -e server.mjs ] || cp server.mjs server.old
mv server.new server.mjs
systemctl restart online
# A version that does not answer gives way to the one before it.
OK=; for _ in $(seq 20); do sleep 1; if curl -sf -m 2 http://127.0.0.1:8080/health >/dev/null; then OK=1; break; fi; done
if [ -z "$OK" ]; then
  echo "the new version does not answer" >&2
  [ ! -e server.old ] || { mv server.old server.mjs; systemctl restart online; echo "the one before it runs again" >&2; }
  exit 1
fi
# (without a certificate Caddy waits longer after every try, up to a day: the name may be right by now)
[ -n "$(find /var/lib/caddy -name '*.crt' -print -quit)" ] || systemctl restart caddy
C
# Runs as `online`, like all that touches that user's folder: root would follow a link the program left there.
# Cities and providers by address (DB-IP Lite, CC BY 4.0, https://db-ip.com), new every month.
cat > /usr/local/bin/online-geo <<'C'
#!/bin/bash
set -euo pipefail
D=/var/lib/online/geo
for k in city asn; do for m in "$(date +%Y-%m)" "$(date -d '20 days ago' +%Y-%m)"; do
  curl -sfL --connect-timeout 10 -m 300 "https://download.db-ip.com/free/dbip-$k-lite-$m.mmdb.gz" | gunzip > "$D/$k.new" && [ -s "$D/$k.new" ] && mv "$D/$k.new" "$D/$k.mmdb" && break
done; done
C
# What outlives this machine: measurements and certificate; with "journal" also the system's last words.
cat > /usr/local/bin/online-keep <<'C'
#!/bin/bash
export AWS_REGION=${region} AWS_DEFAULT_REGION=${region}
T=$(mktemp -d)
BAD=0; put() { aws s3 cp "$1" "$2" --only-show-errors || BAD=1; }
own() { timeout 60 runuser -u online -- "$@"; }      # (that user's files: root follows no link there)
there() { [ -e "$1" ] || [ -L "$1" ]; }      # (one that is there and cannot be read is told)
DAYS=$(date -u +%F); [ "$(date -u +%H)" != 00 ] || DAYS="$DAYS $(date -u -d yesterday +%F)"
for d in $DAYS; do F=/var/lib/online/log/$d.jsonl; there "$F" && { own gzip -c "$F" > "$T/day" && put "$T/day" "s3://${bucket}/logs/days/$d.jsonl.gz" || BAD=1; }; done
S=/var/lib/online/log/summary.jsonl; there "$S" && { own cat $S > "$T/summary" && put "$T/summary" "s3://${bucket}/logs/summary.jsonl" || BAD=1; }
timeout 120 aws s3 sync /var/lib/caddy/ "s3://${bucket}/certificate/" --no-follow-symlinks --exclude '*.lock' --exclude '.bash*' --only-show-errors || BAD=1
# (not Caddy's: it may name visitors' addresses)
[ "$${1:-}" != journal ] || { journalctl -u online -n 2000 --no-pager | gzip > "$T/journal"; put "$T/journal" "s3://${bucket}/logs/journal/$(date -u +%Y%m%d-%H%M%S).txt.gz"; }
rm -f "$T/day" "$T/summary" "$T/journal"; rmdir "$T"
exit $BAD
C
cat > /usr/local/bin/online-minute <<'C'
#!/bin/bash
export AWS_REGION=${region} AWS_DEFAULT_REGION=${region}
# Does it answer where the players ask, by its name and its address, with a certificate good for another week, and is there room on the disk?
if curl -sf -m 10 https://${host}/health >/dev/null; then
  touch /opt/online/answered
  CRT=$(find /var/lib/caddy -name '${host}.crt' -printf '%T@ %p\n' | sort -rn | head -1 | cut -d' ' -f2-)
  if timeout 5 runuser -u caddy -- openssl x509 -checkend 604800 -noout -in "$CRT" >/dev/null && [ "$(df --output=pcent / | tail -1 | tr -dc 0-9)" -lt 90 ]; then
    aws cloudwatch put-metric-data --namespace ${namespace} --metric-name Answers --value 1
  fi
fi
# (it could not be fetched when the machine was set up, or there was none yet)
[ -e /opt/online/server.mjs ] || timeout 120 /usr/local/bin/online-update
# Ten minutes without the program on a machine where it has run: a new machine. (Where it never ran, the next one would be no better.)
if curl -sf -m 5 http://127.0.0.1:8080/health >/dev/null; then echo 0 > /run/online-silent
else
  N=$(( $(cat /run/online-silent 2>/dev/null || echo 0) + 1 )); echo $N > /run/online-silent
  if [ $N -ge 10 ] && [ -e /opt/online/answered ]; then
    timeout 60 /usr/local/bin/online-keep journal
    T=$(curl -sf -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60')
    aws autoscaling set-instance-health --health-status Unhealthy --instance-id "$(curl -sf -H "X-aws-ec2-metadata-token: $T" http://169.254.169.254/latest/meta-data/instance-id)"
  fi
fi
# Said only when there is something to say: the program ended by itself and was started again (every room was lost), or the measurements
# were not put away.
trouble() { aws cloudwatch put-metric-data --namespace ${namespace} --metric-name Trouble --value 1 && echo "trouble: $1" >&2; }
N=$(systemctl show online -p NRestarts --value); { [ "$${N:-0}" -le "$(cat /run/online-restarts 2>/dev/null || echo 0)" ] || trouble restarted; } && echo "$${N:-0}" > /run/online-restarts      # (not told: tried again in a minute)
[ $((10#$(date +%M) % 15)) != 0 ] || {
  /usr/local/bin/online-keep || trouble "not kept"
  ! timeout 60 runuser -u online -- tail -n 50 "/var/lib/online/log/$(date -u +%F).jsonl" 2>/dev/null | grep -q '"type":"full"' || trouble "the day is full"
}
C
# Once a week, when nobody flies: what was updated under the running system is started.
cat > /usr/local/bin/online-rest <<'C'
#!/bin/bash
[ "$(cut -d. -f1 /proc/uptime)" -gt 172800 ] || exit 0
curl -sf -m 5 http://127.0.0.1:8080/health | grep -q '"rooms":0[,}]' && systemctl reboot
C
chmod 755 /usr/local/bin/online-*
cat > /etc/systemd/system/online-rest.service <<'C'
[Service]
Type=oneshot
ExecStart=/usr/local/bin/online-rest
C
cat > /etc/systemd/system/online-rest.timer <<'C'
[Timer]
OnCalendar=Tue *-*-* 01..04:10
[Install]
WantedBy=timers.target
C
cat > /etc/systemd/system/online-minute.service <<'C'
[Service]
Type=oneshot
ExecStart=/usr/local/bin/online-minute
C
# (stopped after the program and before the network, whenever the machine goes down)
cat > /etc/systemd/system/online-keep.service <<'C'
[Unit]
After=network-online.target
Before=online.service caddy.service
Wants=network-online.target
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/true
ExecStop=/usr/local/bin/online-keep journal
TimeoutStopSec=60
[Install]
WantedBy=multi-user.target
C
cat > /etc/systemd/system/online-minute.timer <<'C'
[Timer]
OnCalendar=minutely
[Install]
WantedBy=timers.target
C
cat > /etc/systemd/system/online-geo.service <<'C'
[Service]
Type=oneshot
User=online
NoNewPrivileges=yes
IPAddressDeny=169.254.169.254
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=/var/lib/online/geo
ExecStart=/usr/local/bin/online-geo
C
cat > /etc/systemd/system/online-geo.timer <<'C'
[Timer]
OnCalendar=*-*-03 04:00
Persistent=true
[Install]
WantedBy=timers.target
C
systemctl daemon-reload
systemctl enable --now caddy online-minute.timer online-geo.timer online-rest.timer online-keep.service
systemctl start --no-block online-geo.service      # (the program looks for new ones every hour)
trap - EXIT      # (a store without a program, or with a broken one, is no better on the next machine)
systemctl enable online; /usr/local/bin/online-update
