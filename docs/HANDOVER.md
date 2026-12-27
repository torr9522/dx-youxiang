# Developer handover

Start at `AGENTS.md`, then follow its required order through `docs/CURRENT_BASELINE.md`, development history, architecture, data, security, and testing documents. Do not rely on an earlier chat or deployment report. The server code is in `src/server`, the React UI in `src/client`, deployment assets in `deploy`, lifecycle scripts in `scripts`, and reusable Codex workflows in `.agents/skills`.

Important invariants:

- Never accept a Stalwart account ID from the browser.
- Resolve every email and attachment through the selected application mailbox row.
- Keep receive enabled and external login/send disabled for every new mailbox.
- Enable `emailSend` and JMAP submission permissions only when both per-mailbox switches are enabled.
- Derive `From` and JMAP account identity from the server-resolved mailbox row; never accept them from the browser.
- Use mailbox-user credentials for mailbox-user JMAP submission. For an administrator, use the protected service identity only after rechecking selected-mailbox ownership and `emailSend`; keep SMTP relay unauthenticated access denied.
- Passwords may be accepted only over authenticated CSRF-protected routes and must never be logged or returned.
- Keep mail HTML sanitization and remote-image blocking server-side.
- Test backup changes with an isolated restore, not by copying live RocksDB.
- Keep the Phase 2 read cache in memory only. Its key must retain session generation, role, numeric mailbox ID, folder/message identity, search filters and pagination; clear it on logout/401 and invalidate mailbox entries after mutations.
- Identify the system-default mailbox group only by `is_system_default`, never by the mutable display name. Keep it at sort position zero, allow rename, and reject delete, demotion or reorder in both SQLite and the API.
- Treat groups as SQLite-only organization metadata. Moving a mailbox must never recreate its Stalwart account or alter mail, credentials, permissions, folders or attachments.
- Mailbox notes are SQLite-only metadata. Creation and editing use `src/server/mailbox-note.ts`; the strict administrator route is `PATCH /api/mailboxes/:id/note`. Keep note-only mutations, metadata-generation invalidation, search replacement, and text-only rendering covered together.
- Distinguish repository defaults from production policy. v0.1.11 retains the installer behavior that enables `dx-youxiang-backup.timer`, while the current production policy keeps only that project timer disabled and uses authorized manual ZIP disaster-recovery backups. Do not re-enable it, prune historical recovery points, or change another project's schedule without explicit authorization.

Release gates are typecheck, lint, unit/integration tests, production build, runtime dependency audit, license audit, Gitleaks history scan, SBOM generation, remote protocol tests and a real external inbound message. Do not tag a release stable while an external gate is pending.

The preserved original history is evidence, while the first public history must be scrubbed of live environment identifiers. Never delete the encrypted original Git bundle after public-history preparation.

Before starting work, fetch the authorized repository and verify HEAD, branch, worktree, latest Stable tag, immutable release, and relevant source. For any server task, re-audit the actual environment and authorization scope. Keep unexecuted gates `PENDING` rather than inheriting a past PASS.

Set `/etc/dx-youxiang/monitor.env` to the single line `BACKUP_MODE=manual` (root-owned, mode 0600) on manual hosts and keep only `dx-youxiang-backup.timer` disabled and inactive. Missing configuration selects automatic mode. Never infer policy from a failed or stopped timer.
