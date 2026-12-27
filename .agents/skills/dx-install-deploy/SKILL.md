---
name: dx-install-deploy
description: Install or upgrade Dx Youxiang natively on supported Debian hosts while preserving existing Caddy sites and avoiding global Node.js or container changes.
---

# Dx Install Deploy

Use for fresh-host installation, coexist installation, upgrade, rollback, or uninstallation.

## Inputs

Require Debian 12 AMD64, root authorization, a fixed release, mail domain, mail hostname, administrator password, correct public A/MX records, and the intended deployment mode.

## Workflow

1. Read `docs/DEPLOYMENT.md`, `docs/INSTALLER_DESIGN.md`, and `docs/UPGRADE.md`.
2. Audit resources, ports, services, Caddy imports, DNS, time sync, and firewall state before mutation.
3. Use the release `install.sh`; do not manually preinstall a missing dependency during acceptance.
4. In coexist mode back up Caddy, add only the project include, validate before reload, and recheck every pre-existing site.
5. Verify systemd enablement, `/healthz`, `/readyz`, SMTP 25, IMAPS 993, TLS, the installer's default enabled backup timer/initial backup, and the project-owned outbound SMTP nftables policy.
6. Separately determine the authorized operational backup policy. The current production policy disables only `dx-youxiang-backup.timer` after the initial backup, preserves scripts/history, and uses manual off-host ZIP recovery; do not treat that state as the installer default. Set `/etc/dx-youxiang/monitor.env` to the single line `BACKUP_MODE=manual` (root-owned, mode 0600) on manual hosts and keep only `dx-youxiang-backup.timer` disabled and inactive. Missing configuration selects automatic mode. Never infer policy from a failed or stopped timer.

## Safety And Acceptance

Never use containers, replace global Node.js, clear firewall rules, overwrite a Caddyfile, wildcard-disable timers, or restart unrelated services. An install passes only from a clean supported host using a fixed remote release with no manual repair. On failure preserve logs, roll back Caddy or the release symlink where supported, and diagnose the root cause in source before retrying.
