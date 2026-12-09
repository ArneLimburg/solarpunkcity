#!/usr/bin/env bash
# Restricts outbound traffic of the dev container to an allowlist, so that Claude Code can run
# with fewer permission prompts without reaching arbitrary hosts. Runs as root on every start
# (postStartCommand via sudo). The first argument is SOLARPUNK_FIREWALL of the host: "off" skips it.
# The second argument is CODESPACES of the container: GitHub Codespaces reaches the container through
# relay tunnels with changing addresses, which the allowlist would cut off, so it is skipped there.
set -euo pipefail
IFS=$'\n\t'

if [ "${1:-on}" = "off" ]; then
  echo "Firewall disabled (SOLARPUNK_FIREWALL=off)"
  exit 0
fi

if [ "${2:-false}" = "true" ] || [ -d /workspaces/.codespaces ]; then
  echo "Firewall skipped in GitHub Codespaces"
  exit 0
fi

ALLOWED_DOMAINS=(
  # npm
  "registry.npmjs.org"
  # Claude Code
  "api.anthropic.com"
  "claude.ai"
  "console.anthropic.com"
  "platform.claude.com"
  "statsig.com"
  "sentry.io"
  # Playwright browser downloads
  "cdn.playwright.dev"
  "playwright.download.prss.microsoft.com"
  # VS Code server and extensions
  "update.code.visualstudio.com"
  "marketplace.visualstudio.com"
  "vscode.blob.core.windows.net"
)

# Keep Docker's embedded DNS rules (127.0.0.11) across the flush
DOCKER_DNS_RULES=$(iptables-save -t nat | grep "127\.0\.0\.11" || true)

iptables -F
iptables -X
iptables -t nat -F
iptables -t nat -X
iptables -t mangle -F
iptables -t mangle -X
ipset destroy allowed-domains 2>/dev/null || true

if [ -n "$DOCKER_DNS_RULES" ]; then
  iptables -t nat -N DOCKER_OUTPUT 2>/dev/null || true
  iptables -t nat -N DOCKER_POSTROUTING 2>/dev/null || true
  echo "$DOCKER_DNS_RULES" | xargs -L 1 iptables -t nat
fi

# DNS, SSH (git over SSH to GitHub) and loopback before the restrictions
iptables -A OUTPUT -p udp --dport 53 -j ACCEPT
iptables -A INPUT -p udp --sport 53 -j ACCEPT
iptables -A OUTPUT -p tcp --dport 53 -j ACCEPT
iptables -A INPUT -p tcp --sport 53 -j ACCEPT
iptables -A OUTPUT -p tcp --dport 22 -j ACCEPT
iptables -A INPUT -p tcp --sport 22 -m state --state ESTABLISHED -j ACCEPT
iptables -A INPUT -i lo -j ACCEPT
iptables -A OUTPUT -o lo -j ACCEPT

ipset create allowed-domains hash:net

# GitHub publishes its address ranges
echo "Fetching GitHub IP ranges..."
gh_ranges=$(curl -fsS --max-time 20 https://api.github.com/meta)
if ! echo "$gh_ranges" | jq -e '.web and .api and .git' >/dev/null; then
  echo "ERROR: unexpected answer from api.github.com/meta"
  exit 1
fi
while read -r cidr; do
  ipset add allowed-domains "$cidr" -exist
done < <(echo "$gh_ranges" | jq -r '(.web + .api + .git + .packages)[]' | grep -v ':' | aggregate -q)

for domain in "${ALLOWED_DOMAINS[@]}"; do
  ips=$(dig +short A "$domain" | grep -E '^[0-9]+(\.[0-9]+){3}$' || true)
  if [ -z "$ips" ]; then
    echo "WARNING: could not resolve $domain"
    continue
  fi
  while read -r ip; do
    ipset add allowed-domains "$ip" -exist
  done <<< "$ips"
done

# The host network (Docker gateway) stays reachable, e.g. for port forwarding
HOST_IP=$(ip route | awk '/default/ { print $3; exit }')
if [ -n "$HOST_IP" ]; then
  HOST_NETWORK=$(echo "$HOST_IP" | sed 's/\.[0-9]*$/.0\/24/')
  iptables -A INPUT -s "$HOST_NETWORK" -j ACCEPT
  iptables -A OUTPUT -d "$HOST_NETWORK" -j ACCEPT
fi

iptables -P INPUT DROP
iptables -P FORWARD DROP
iptables -P OUTPUT DROP

iptables -A INPUT -m state --state ESTABLISHED,RELATED -j ACCEPT
iptables -A OUTPUT -m state --state ESTABLISHED,RELATED -j ACCEPT
iptables -A OUTPUT -m set --match-set allowed-domains dst -j ACCEPT
# Reject instead of drop, so blocked requests fail fast
iptables -A OUTPUT -j REJECT --reject-with icmp-admin-prohibited

echo "Verifying firewall..."
if curl -fsS --connect-timeout 5 https://example.com >/dev/null 2>&1; then
  echo "ERROR: example.com is reachable, the firewall does not work"
  exit 1
fi
if ! curl -fsS --connect-timeout 5 https://api.github.com/zen >/dev/null 2>&1; then
  echo "ERROR: api.github.com is not reachable"
  exit 1
fi
echo "Firewall active: only the allowlisted hosts are reachable"
