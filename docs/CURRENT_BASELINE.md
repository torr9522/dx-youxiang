# Current Project Baseline

This document is the first current-state reference for a maintainer who has no prior chat or deployment context. It describes the public v0.1.11 codebase. It contains no private deployment identifiers or secrets.

## 1. Project Purpose

Dx Youxiang is a self-hosted mailbox administration and webmail application for Stalwart Mail Server. It gives one administrator a Chinese management interface and gives explicitly enabled mailbox users isolated webmail access. Each managed address is a real independent Stalwart account.

The project does not replace the mail server, implement its own MTA, provide a shared catch-all Inbox, expose public registration, support bulk marketing mail, or provide POP3/Exchange compatibility. Stalwart remains the protocol and canonical mail-data authority.

## 2. Current Stable Version

- Stable: `v0.1.11`
- Annotated tag: `v0.1.11` (the tag target is the authoritative full commit)
- Release: <https://github.com/torr9522/dx-youxiang/releases/tag/v0.1.11>
- Default branch: `main`

Always fetch and verify the live tag target and release assets before relying on this snapshot. The previous Stable `v0.1.10` remains immutable at `bf8723ac0d9df88162f7994908d642f6139996b0`.

## 3. Product Functions

- Unified role-detected login for the administrator and enabled mailbox users.
- Administrator creation, batch creation, deletion, permission control, password reset, domain management, and audit history.
- Administrator mailbox-note editing and clearing through the existing desktop note cell or narrow-screen modal, with immediate search/list synchronization.
- Single-level mailbox groups with one protected default group, rename, collapse/expand, persistent ordering, drag/button sorting, group-aware creation, mailbox movement, and three deletion modes.
- Mailbox-user and administrator webmail with Inbox, Junk, Sent, Drafts, Trash-safe deletion, server-side search, read filters, and pagination.
- Compose, reply, reply-all, forward, attachments, drafts, and JMAP EmailSubmission when sending is enabled.
- Safe HTML presentation, CID images, consent-based remote images, verification-code extraction, and optional in-place translation.
- IMAPS 993, authenticated SMTP Submission on 587/465, and direct MX delivery over SMTP 25.
- Multiple hosted domains with one default suffix and MX verification.

## 4. Technical Architecture

- React 19 renders the role-aware browser interface and three-column webmail workspace.
- Express 5 is the application policy boundary, HTTP API, session layer, and Stalwart adapter.
- SQLite in WAL mode stores application-owned identities, mappings, permissions, organization, sessions, settings, and audit data.
- Stalwart 1.0.1 owns mailbox accounts, credentials, messages, folders, flags, attachments, JMAP, SMTP, IMAP, delivery queue, and DKIM state.
- JMAP connects the backend to account-scoped mail data and submission operations. It is not exposed to browsers.
- Caddy terminates public HTTPS and proxies only to the loopback application listener.
- Certbot is the sole ACME client for the shared mail certificate.
- systemd owns lifecycle, health monitoring, certificate retry/renewal integration, firewall application, and the shipped backup timer.
- nftables enforces the project SMTP boundary, including Stalwart-only outbound TCP 25.

## 5. Data Ownership And Identity

Stalwart is canonical for:

- Independent mailbox User accounts and their authentication data.
- Messages, raw MIME, folders, keywords/read state, blobs, and attachments.
- IMAP, SMTP, Submission, JMAP, queue state, and DKIM management data.

SQLite is canonical for:

- Administrator sessions and audit metadata. The administrator username/password hash itself is protected runtime configuration, not a SQLite row.
- Numeric mailbox IDs and their immutable Stalwart `accountId` mappings.
- External-login and send-permission mirrors.
- Single-level mailbox groups and each mailbox's `group_id`.
- Hosted-domain metadata.
- Role-bound sessions, login attempts, translation settings/cache, and other application state.

The numeric SQLite mailbox ID and Stalwart `accountId` are different identifiers. The browser may submit only the numeric application ID. The backend must resolve the immutable account ID from SQLite for each account-scoped operation.

## 6. Key Design Decisions

- Every address is an independent Stalwart User, not an alias or catch-all recipient.
- Mailbox groups are lightweight SQLite organization metadata. They are not JMAP folders or Stalwart Mailboxes.
- The system default group is identified by `is_system_default=1`, never by the mutable display name. It remains first and cannot be deleted or moved, but administrators may rename it.
- Moving a mailbox changes only `mailboxes.group_id`; it does not recreate an account or modify mail, credentials, account IDs, attachments, or permissions.
- Mailbox notes are SQLite-only metadata. Creation and editing share a trimmed 500-character rule; the strict administrator/CSRF endpoint changes no Stalwart or other mailbox field.
- The backend ignores browser-supplied Stalwart account IDs and sender identities. It derives From from the selected server-resolved mailbox.
- New mailboxes receive mail, while external login and sending are independently disabled by default. Effective sending requires both switches.
- The browser mail-read cache is a 96-entry in-memory LRU with 10-second freshness, five-minute maximum stale reuse, stale-while-revalidate, and exact in-flight request deduplication.
- Cache keys include session generation, role, numeric mailbox ID, folder/message identity, filters, and pagination. Mail data is never cached in browser persistent storage.
- A separate session-scoped mailbox-metadata generation guard prevents a pre-save list response from restoring an old note and is cleared on session replacement, logout, or 401.
- Junk is discovered by the standard JMAP `junk` role and changed through account-bound JMAP membership/keyword operations. The application does not classify message text itself.

## 7. Repository Map

- `src/client`: React routes, pages, dialogs, grouped sidebar, and memory cache.
- `src/server`: Express routes, authorization, SQLite migrations, Stalwart/JMAP integration, message safety, translation, and remote-image controls.
- `scripts`: install, upgrade, backup, restore, migration, firewall, release, and maintenance utilities.
- `deploy`: systemd, Caddy, Certbot, logrotate, and deployment templates.
- `tests`: Vitest/Supertest/React Testing Library contracts and regressions.
- `docs`: architecture, data, operations, recovery, testing, release, migration, history, and handover knowledge.
- `.agents/skills`: task-specific Codex workflows. Skills do not grant operational authorization.

## 8. Supported Runtime

- Debian 12 AMD64.
- Project-private Node.js `26.13.0` under `/opt/dx-youxiang/runtime/node`.
- Stalwart `1.0.1`.
- Fresh-install Caddy `2.11.7`; coexist mode preserves the already installed active Caddy binary.

The project-private Node runtime is distinct from any server-global `node` command. Application services and scripts use the private runtime; documentation must not infer its version from the global installation.

## 9. Installed Paths

- `/opt/dx-youxiang/releases/<version>`: immutable release directories.
- `/opt/dx-youxiang/current`: active release symlink.
- `/opt/dx-youxiang/runtime`: project-private Node runtime.
- `/etc/dx-youxiang`: application environment, protected service credentials, Restic configuration, certificate metadata, and shared TLS material.
- `/etc/stalwart`: Stalwart registry/configuration and protected startup environment.
- `/var/lib/dx-youxiang`: SQLite database and application-owned runtime state.
- `/var/lib/stalwart`: canonical Stalwart RocksDB Data/Blob/Search store.
- `/var/backups/dx-youxiang`: default protected local Restic repository and staging root.

The actual Caddy project include is `/etc/caddy/sites-enabled/dx-youxiang.caddy` on a fresh install and `/etc/caddy/dx-youxiang.caddy` in coexist mode.

## 10. Security Boundaries

- Administrator and mailbox-user sessions have distinct roles. A mailbox-user session binds one numeric mailbox ID and immutable Stalwart account ID.
- Session cookies are HTTP-only, secure in production, SameSite strict, and backed by hashed random tokens. Mutations require CSRF.
- The application rechecks external login and send permission at protected operations.
- The service identity stays server-side. Mailbox users use their own encrypted session credential for JMAP submission.
- Message details, flags, attachments, CID images, and remote-image tokens remain bound to the selected account and message.
- HTML is sanitized server-side. Remote images require consent and pass DNS/IP, redirect, size, time, MIME, and signature checks.
- Translation provider keys are administrator-only AES-256-GCM ciphertext derived from the installation secret. Keys, mail text, and provider error bodies are not logged.
- Note updates accept only the note DTO, render as text, and audit the target ID and clear state without recording note content.

See `docs/SECURITY_BOUNDARIES.md` for the complete boundary contract.

## 11. Testing And Release

The standard local gates are:

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npm audit --omit=dev
npm run audit:licenses
npm run sbom
```

Shell syntax, ShellCheck, Gitleaks history scanning, explicit real-identifier scans, Markdown/link checks, and release-asset checksum verification are additional gates. Local tests do not substitute for an immutable release installed on the test server. A Stable release requires applicable real-browser, protocol, isolation, migration, backup/restore, and regression evidence before an authorized production deployment.

## 12. Current Backup Policy

Two different mechanisms must remain explicit:

1. The v0.1.11 repository retains the encrypted Restic workflow. Its installer installs and enables `dx-youxiang-backup.timer`; `scripts/backup.sh` performs offline Stalwart export, consistent SQLite backup, configuration/source capture, Restic retention, prune, and a partial data check.
2. The current production policy disables that project-specific timer and uses operator-authorized, Codex-executed manual disaster-recovery backups. Delivery is one ordinary ZIP without a ZIP password or extra encryption layer, verified by SHA-256, complete read, extraction, SQLite checks, Stalwart import, and isolated content comparison. The operator stores it off-host on a personal system.

Set `/etc/dx-youxiang/monitor.env` to the single line `BACKUP_MODE=manual` (root-owned, mode 0600) on manual hosts and keep only `dx-youxiang-backup.timer` disabled and inactive. Missing configuration selects automatic mode. Never infer policy from a failed or stopped timer.

An explicitly authorized manual backup may use the existing Restic retention policy after offline recovery is verified. Do not prune during a disk audit or deployment. The monitor checks tools, policy, authenticated JMAP, project firewall structure, file permissions, storage and inodes. See [Operations](OPERATIONS.md) for separate device thresholds, natural timer acceptance and limitations. Deployment status requires independent site evidence.

## 13. Known Limits

- Stalwart 1.0.1 has no verified per-account API to terminate an already authenticated IMAP or SMTP connection immediately. New authentication is rejected after a permission change; existing connections may persist until disconnect or timeout.
- Remote SMTP acceptance is not Inbox-placement proof. Historical controlled Gmail acceptance passed SPF, DKIM, and DMARC but landed in Spam, reflecting sender/IP reputation outside this application.
- Recovery evidence can verify attachments only when the selected backup baseline contains attachment samples. A zero-attachment baseline cannot prove content-level restoration of a non-existent sample.
- A complete disaster-recovery exercise should use a separate fresh Debian 12 AMD64 machine. An isolated store/namespace exercise on an existing host is meaningful but is not equivalent to a full fresh-host rehearsal.

## 14. Development Rules

Audit before editing. Check official version-matched documentation and mature open-source patterns where relevant. Prefer small changes that preserve existing architecture, APIs, cache boundaries, and operational ownership. Do not introduce unnecessary dependencies or refactor the whole workspace for a local feature. Add focused tests, complete test-server acceptance before release, and take a verified recoverable backup before an authorized production change. Preserve unrelated websites, shared Caddy, global Node.js, DNS, and other projects.

## 15. New Codex Handover Order

1. Read `AGENTS.md` and this baseline.
2. Read `docs/DEVELOPMENT_HISTORY.md` and `docs/HANDOVER.md`.
3. Read architecture, feature tree, data model, security boundaries, and testing requirements.
4. Load only the task-specific skill and associated operational documents.
5. Fetch the authorized repository and verify branch, HEAD, Stable tag, worktree, release, and relevant source.
6. For any server task, perform a fresh read-only audit before proposing mutation and confirm exact authorization scope.
7. Keep unavailable or unexecuted gates marked `PENDING`; never infer success from historical evidence.

## 16. Documentation Trust Rules

This baseline is a dated project snapshot, not permanent truth. Source, tests, immutable release artifacts, and freshly observed environments take precedence. Historical documents explain why decisions exist but may describe older versions. Before development or operations, verify current HEAD, latest Stable tag, actual installer constants, database schema, installed software, and deployed version. Never use an old report to infer current production data, health, credentials, counts, backup state, or authorization.
