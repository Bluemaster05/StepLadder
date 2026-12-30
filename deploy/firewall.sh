#!/usr/bin/env bash
# Keeps grading containers away from this server and the private network around it. Runs with
# network access, and grader image builds, use Docker's default bridge (docker0); this limits
# that bridge to the public internet and DNS.
#
#   firewall.sh           apply the rules (safe to repeat)
#   firewall.sh install   also apply them on every boot
set -euo pipefail

BRIDGE=docker0
PRIVATE_RANGES=(
  0.0.0.0/8 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 100.64.0.0/10 169.254.0.0/16
  192.0.0.0/24 198.18.0.0/15
  # Azure's own services, which hand out a machine's settings
  168.63.129.16/32
)

# Empties (or creates) our own chain and makes sure traffic from the bridge goes through it first
hook() {
  local ipt=$1 parent=$2 chain=$3
  "$ipt" -w -N "$chain" 2>/dev/null || "$ipt" -w -F "$chain"
  while "$ipt" -w -D "$parent" -i "$BRIDGE" -j "$chain" 2>/dev/null; do :; done
  "$ipt" -w -I "$parent" 1 -i "$BRIDGE" -j "$chain"
}

allow_replies_and_dns() {
  local chain=$1
  iptables -w -A "$chain" -m conntrack --ctstate ESTABLISHED,RELATED -j RETURN
  iptables -w -A "$chain" -p udp --dport 53 -j RETURN
  iptables -w -A "$chain" -p tcp --dport 53 -j RETURN
}

apply() {
  # Traffic through this server: to other containers, the local network and the internet
  hook iptables DOCKER-USER STEPLADDER-OUT
  allow_replies_and_dns STEPLADDER-OUT
  # A package mirror on your network needs its own rule here, before the drops:
  #   iptables -w -A STEPLADDER-OUT -d 10.1.2.3 -p tcp --dport 443 -j RETURN
  local range
  for range in "${PRIVATE_RANGES[@]}"; do
    iptables -w -A STEPLADDER-OUT -d "$range" -j DROP
  done

  # Traffic to this server itself, e.g. SSH. DOCKER-USER never sees it
  hook iptables INPUT STEPLADDER-HOST
  allow_replies_and_dns STEPLADDER-HOST
  iptables -w -A STEPLADDER-HOST -j DROP
  if ip6tables -w -L INPUT -n >/dev/null 2>&1; then
    hook ip6tables INPUT STEPLADDER-HOST
    ip6tables -w -A STEPLADDER-HOST -j DROP
  fi
  # Docker gives the bridge no IPv6 unless you turn it on. Its private ranges aren't listed
  # here, so it stays off for graders
  if ip6tables -w -L DOCKER-USER -n >/dev/null 2>&1; then
    hook ip6tables DOCKER-USER STEPLADDER-OUT
    ip6tables -w -A STEPLADDER-OUT -j DROP
  fi
}

install_service() {
  # A copy outside the checkout, so switching versions can't leave boot without it
  install -m 755 "$0" /usr/local/sbin/stepladder-firewall
  if [ ! -d /run/systemd/system ]; then
    echo "No systemd here: run /usr/local/sbin/stepladder-firewall after every boot." >&2
    return
  fi
  cat >/etc/systemd/system/stepladder-firewall.service <<'UNIT'
[Unit]
Description=Network limits for StepLadder grading containers
After=docker.service
Requires=docker.service
PartOf=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/sbin/stepladder-firewall

[Install]
WantedBy=multi-user.target docker.service
UNIT
  systemctl daemon-reload
  systemctl enable --quiet stepladder-firewall.service
  systemctl restart stepladder-firewall.service
}

if [ "$(id -u)" -ne 0 ]; then
  echo "Error: run this with sudo" >&2
  exit 1
fi
apply
if [ "${1:-}" = install ]; then install_service; fi
echo "Grading containers can reach the public internet and DNS only."
