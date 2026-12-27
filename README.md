# Dx 邮箱

Dx 邮箱 (`dx-youxiang`) is a mailbox administration and webmail application for [Stalwart Mail Server](https://stalw.art/). It creates independent Stalwart users, keeps every account isolated, and provides one role-aware login for the administrator and enabled mailbox users.

Latest stable version: `v0.1.11`.

New maintainers should begin with [Current project baseline](docs/CURRENT_BASELINE.md), then follow [AGENTS.md](AGENTS.md)'s context-loading order.

## What it provides

- Real mailbox accounts, never aliases or a shared catch-all inbox
- Chinese administrator UI with mailbox, message, attachment and domain management
- Single-level mailbox address groups with persistent ordering, collapse controls and safe member migration
- Per-mailbox external-login and send switches, both disabled by default
- Administrator and mailbox-user webmail with Inbox, Sent, Drafts and Junk, including server-side search, spam/not-spam actions, Trash-safe deletion, compose, reply, forward and attachments
- IMAPS plus authenticated SMTP Submission on 587 STARTTLS and 465 implicit TLS
- JMAP access scoped server-side to the selected mailbox account ID
- Sanitized HTML mail, blocked remote images and safe attachment downloads
- Optional click-to-translate message bodies with preserved HTML layout, encrypted provider settings and server-side caching
- Direct server-to-server SMTP delivery without a third-party relay
- SQLite WAL application database and Stalwart RocksDB mail storage
- Systemd services, health checks, the shipped encrypted Restic workflow, and migration/disaster-recovery documentation

## Requirements

- Debian 12 AMD64, at least 768 MiB RAM and 5 GiB free disk; 1 GiB RAM and 20 GiB free are recommended
- Root access, a static IPv4 address, inbound TCP 25/80/443/465/587/993, and provider-permitted outbound TCP 25
- A and MX records plus PTR, SPF, DKIM and DMARC before public delivery acceptance
- No Cloudflare proxy on the mail host

Project-private Node.js 26.13.0, Stalwart 1.0.1 and fresh-install Caddy 2.11.7 are pinned. The installer verifies their official checksums or Stalwart Sigstore attestation. Existing-Caddy mode preserves the installed Caddy binary and adds only `/etc/caddy/dx-youxiang.caddy` after full configuration validation. Certbot is the sole ACME client; `ACME_MODE=staging|production` selects an explicit Let's Encrypt directory without fallback.

## Installation

Every version is installed from its immutable GitHub Release asset. A minimal Debian installation may contain neither `curl` nor `wget`, so the single command first installs the TLS bootstrap dependencies with Debian's package manager. Example for an explicitly pinned `v0.1.11` installation:

```sh
apt-get update && apt-get install -y ca-certificates curl tar && DX_YOUXIANG_VERSION=0.1.11 bash <(curl -fsSL https://raw.githubusercontent.com/torr9522/dx-youxiang/v0.1.11/install.sh)
```

The installer asks only for the mail domain, mail hostname, and administrator password. It verifies public and authoritative A/MX answers, release checksums, pinned upstream binaries, Caddy configuration, TLS issuance, systemd services, firewall policy, initial encrypted backup, and readiness. Public SMTP remains gated until trusted TLS, readiness, and the initial encrypted backup pass. The installer never edits DNS.

Install the latest stable release with:

```sh
apt-get update && apt-get install -y ca-certificates curl tar && bash <(curl -fsSL https://raw.githubusercontent.com/torr9522/dx-youxiang/v0.1.11/install.sh)
```

See [Deployment](docs/DEPLOYMENT.md), [Architecture](docs/ARCHITECTURE.md), [Operations](docs/OPERATIONS.md), and [Backup and restore](docs/BACKUP_RESTORE.md) before using the server for important mail.

The v0.1.11 installer retains the existing behavior of enabling the project backup timer by default. Repository Restic behavior and an operator's production backup policy are separate concerns; the current maintained policy and manual ZIP disaster-recovery workflow are documented in [Backup and restore](docs/BACKUP_RESTORE.md). Never upload a deployment backup to this public repository.

## Development

```sh
npm ci
npm run dev
npm test
npm run typecheck
npm run lint
npm run build
npm audit --omit=dev
npm run audit:licenses
npm run sbom
```

Use `.env.example` with fictional local values. Never copy production environment files, messages, databases, certificates or backups into the repository.

## Security model

The browser authenticates only to Dx 邮箱. Administrators use Argon2id application authentication. Mailbox users use their full address and existing Stalwart password; the session is bound to one SQLite mailbox ID and immutable Stalwart account ID. The backend never accepts a browser-supplied JMAP `accountId` or sender identity. Administrator sending is also bound to the selected server-resolved mailbox and cannot bypass `emailSend=false`. `emailReceive` stays enabled, while `authenticate` follows external login and mailbox-client sending is effective only when both switches are enabled.

The Stalwart HTTP/JMAP listener and Node application bind to loopback. Public mail listeners are SMTP 25, IMAPS 993, Submission 587 STARTTLS and Submissions 465 implicit TLS. POP3 and ManageSieve are absent. A project-owned nftables table permits new outbound TCP 25 only for the Stalwart service user and rejects other processes' new SMTP connections.

## License

Dx 邮箱 is MIT licensed. Stalwart is a separate upstream program distributed under its upstream dual-license terms and is downloaded from its official release; its binary and source are not incorporated into this repository. See [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES).

Set `/etc/dx-youxiang/monitor.env` to the single line `BACKUP_MODE=manual` (root-owned, mode 0600) on manual hosts and keep only `dx-youxiang-backup.timer` disabled and inactive. Missing configuration selects automatic mode. Never infer policy from a failed or stopped timer.
