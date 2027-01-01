#!/bin/bash
# A new machine becomes the room server. Nothing on it is kept: program, certificate and measurements are in the bucket.
set -euxo pipefail
export AWS_DEFAULT_REGION=${region} HOME=/root
T=$(curl -sf -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 300')
ID=$(curl -sf -H "X-aws-ec2-metadata-token: $T" http://169.254.169.254/latest/meta-data/instance-id)
aws ec2 associate-address --allocation-id ${address} --instance-id "$ID" --allow-reassociation
for i in $(seq 30); do sleep 2; aws s3 ls "s3://${bucket}/" >/dev/null && break; done     # (the line comes back with the new address)

dnf -y install nodejs22 dnf-automatic
sed -i 's/^apply_updates.*/apply_updates = yes/; s/^upgrade_type.*/upgrade_type = security/' /etc/dnf/automatic.conf
systemctl enable --now dnf-automatic.timer

useradd --system --home /var/lib/online --create-home online
useradd --system --home /var/lib/caddy --create-home caddy
install -d -o online -g online -m 700 /var/lib/online/log /var/lib/online/geo
install -d /opt/online

V=${caddy}; cd /tmp
curl -sfLO "https://github.com/caddyserver/caddy/releases/download/v$V/caddy_$${V}_linux_amd64.tar.gz"
curl -sfLO "https://github.com/caddyserver/caddy/releases/download/v$V/caddy_$${V}_checksums.txt"
grep " caddy_$${V}_linux_amd64.tar.gz\$" "caddy_$${V}_checksums.txt" | sha512sum -c -
tar xzf "caddy_$${V}_linux_amd64.tar.gz" -C /usr/local/bin caddy; rm -f caddy_*
aws s3 sync "s3://${bucket}/certificate/" /var/lib/caddy/ --only-show-errors; chown -R caddy:caddy /var/lib/caddy
aws s3 sync "s3://${bucket}/logs/days/" /var/lib/online/log/ --only-show-errors
aws s3 cp "s3://${bucket}/logs/summary.jsonl" /var/lib/online/log/ --only-show-errors || true
chown -R online:online /var/lib/online

mkdir -p /etc/caddy; cat > /etc/caddy/Caddyfile <<'C'
{
  admin off
  servers { protocols h1 h2 }
}
${host} {
  header -Server
  reverse_proxy 127.0.0.1:8080 { header_up X-Forwarded-For {remote_host} }
}
C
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
[Service]
User=online
EnvironmentFile=/etc/online.env
ExecStart=/usr/bin/node-22 /opt/online/server.mjs
Restart=always
RestartSec=1
LimitNOFILE=65536
NoNewPrivileges=yes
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
[Service]
User=caddy
Environment=XDG_DATA_HOME=/var/lib/caddy XDG_CONFIG_HOME=/var/lib/caddy
ExecStart=/usr/local/bin/caddy run --config /etc/caddy/Caddyfile
Restart=always
RestartSec=2
LimitNOFILE=65536
AmbientCapabilities=CAP_NET_BIND_SERVICE
NoNewPrivileges=yes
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
aws s3 cp "s3://${bucket}/releases/server.mjs" /opt/online/server.new --only-show-errors
/usr/bin/node-22 --check --input-type=module < /opt/online/server.new
mv /opt/online/server.new /opt/online/server.mjs
systemctl restart online
C
# Cities and providers by address (DB-IP Lite, CC BY 4.0, https://db-ip.com), new every month.
cat > /usr/local/bin/online-geo <<'C'
#!/bin/bash
set -euo pipefail
D=/var/lib/online/geo
for k in city asn; do for m in "$(date +%Y-%m)" "$(date -d '20 days ago' +%Y-%m)"; do
  curl -sfL "https://download.db-ip.com/free/dbip-$k-lite-$m.mmdb.gz" | gunzip > "$D/$k.new" && [ -s "$D/$k.new" ] && mv "$D/$k.new" "$D/$k.mmdb" && break
done; done
chown online:online "$D"/*.mmdb
C
cat > /usr/local/bin/online-minute <<'C'
#!/bin/bash
curl -sf -m 5 http://127.0.0.1:8080/health >/dev/null && aws cloudwatch put-metric-data --namespace ${namespace} --metric-name Answers --value 1
[ $((10#$(date +%M) % 5)) = 0 ] || exit 0
aws s3 sync /var/lib/online/log/ "s3://${bucket}/logs/days/" --exclude summary.jsonl --only-show-errors
[ -f /var/lib/online/log/summary.jsonl ] && aws s3 cp /var/lib/online/log/summary.jsonl "s3://${bucket}/logs/summary.jsonl" --only-show-errors
aws s3 sync /var/lib/caddy/ "s3://${bucket}/certificate/" --exclude '*.lock' --only-show-errors
C
chmod 755 /usr/local/bin/online-*
cat > /etc/systemd/system/online-minute.service <<'C'
[Service]
Type=oneshot
Environment=AWS_DEFAULT_REGION=${region}
ExecStart=/usr/local/bin/online-minute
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
/usr/local/bin/online-geo || true
systemctl enable --now caddy online-minute.timer online-geo.timer
systemctl enable online; /usr/local/bin/online-update
