#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 VPS for HesabPro. Run as root:
#   bash setup.sh
set -euo pipefail

apt-get update
DEBIAN_FRONTEND=noninteractive apt-get -y -o Dpkg::Options::=--force-confold upgrade
DEBIAN_FRONTEND=noninteractive apt-get -y install ca-certificates curl git ufw fail2ban unattended-upgrades

# Docker Engine + compose plugin (official repository); skipped if Hostinger's Docker Manager installed it
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable"     > /etc/apt/sources.list.d/docker.list
  apt-get update
  apt-get -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

# Firewall: only SSH, HTTP, HTTPS
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

# 2 GB swap so builds do not run out of memory
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# SSH: keys only (the root password still works in the hPanel browser terminal)
printf 'PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
'   > /etc/ssh/sshd_config.d/10-hesabpro.conf
systemctl reload ssh

systemctl enable --now fail2ban docker
timedatectl set-timezone Asia/Baku
echo "Setup done. Next: clone the repo to /opt/hesabpro and fill deploy/vps/.env"
