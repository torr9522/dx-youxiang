# AGENTS.md

This is the single entry point for Codex and new maintainers of Dx Youxiang.

## Required Context Loading

Before changing anything, read these files in order:

1. `README.md`
2. `docs/CURRENT_BASELINE.md`
3. `docs/DEVELOPMENT_HISTORY.md`
4. `docs/HANDOVER.md`
5. `docs/ARCHITECTURE.md`
6. `docs/FEATURE_TREE.md`
7. `docs/DATA_MODEL.md`
8. `docs/SECURITY_BOUNDARIES.md`
9. `docs/TESTING.md`

Load the narrow task-specific workflow from `.agents/skills` after that common context. Deployment work also requires `docs/DEPLOYMENT.md`, `docs/INSTALLER_DESIGN.md`, and `docs/UPGRADE.md`. Backup or recovery work requires `docs/BACKUP_RESTORE.md`. Migration or production work requires `docs/MIGRATION.md` and `docs/PRODUCTION_DEPLOYMENT.md`.

Project skills are instructions, not authorization. They never grant permission to mutate production, test servers, DNS, GitHub, live mail, or backups.

## Context-Free Rules

- Do not depend on chat history or assume an old deployment report is still true.
- Before every task, inspect the actual Git HEAD, branch, worktree, remotes, latest Stable tag, and relevant source. Fetch before comparing when network access is authorized.
- Source, tests, immutable release assets, and freshly observed environment state outrank historical prose. `docs/CURRENT_BASELINE.md` is a maintained snapshot, not permanent truth.
- Do not copy code or operational values from old conversations. Do not guess the SQLite schema, installed paths, Stalwart capabilities, service state, or production data counts.
- Check the installed Stalwart version and its supported commands before using upstream guidance. Prefer official documentation, source, issues, and tests for the matching version.
- Keep real domains, IPs, mailbox addresses, messages, databases, credentials, private keys, certificates, backups, logs, and environment contents out of the public repository.

## Non-Negotiable Invariants

- Mail sending uses Stalwart JMAP EmailSubmission or authenticated SMTP Submission only. Never add a custom MTA, anonymous relay, bulk sending, POP3, or a third-party relay default.
- Every mailbox is a real Stalwart User account. Never replace accounts with aliases, catch-all routing, or a shared Inbox.
- The browser uses only the numeric SQLite mailbox ID. Resolve its stored Stalwart `accountId` on the server for every message, body, flag, delete, and attachment operation.
- Ordinary accounts keep `emailReceive` enabled. `externalLogin` and `emailSend` are independent and disabled by default; effective sending requires both. The same 6-256 character Stalwart credential authenticates webmail, IMAP, and SMTP.
- Mailbox-user sessions bind one numeric mailbox ID and immutable account ID. Derive From server-side and use the mailbox user's credential for JMAP submission.
- Mailbox groups are single-level SQLite metadata, not Stalwart mailboxes. Identify the default group only by `is_system_default=1`; its name is mutable, but its identity, first position, delete protection, and move protection are not.
- Mailbox notes are SQLite-only metadata. Creation and editing share `src/server/mailbox-note.ts`; only an authenticated administrator with CSRF may call the strict note-only endpoint. Do not synchronize note edits into Stalwart or log note content.
- Do not claim existing IMAP or SMTP sessions are immediately revoked. Stalwart 1.0.1 only has verified immediate rejection for new authentication.
- Never copy running RocksDB as a backup. Use a matching-version Stalwart export and prove restore in an isolated empty store.
- Native Debian/systemd only. Do not add Docker, Compose, Podman, or a global Node.js dependency.

## Backup Policy

The repository and the current production policy are intentionally distinct:

- v0.1.11 still ships `scripts/backup.sh`, `scripts/restore.sh`, and `dx-youxiang-backup.timer`. The installer enables that project timer by default.
- The current production policy disables only `dx-youxiang-backup.timer` and uses operator-authorized, Codex-executed manual disaster-recovery backups. Do not silently re-enable it.
- Manual disaster-recovery delivery is one ordinary, unencrypted-at-the-ZIP-layer ZIP with SHA-256/full-read verification and context-free recovery documentation, stored off-host by the operator. The archive is sensitive even without a ZIP password and must never be uploaded to GitHub.
- Restic remains in the repository and uses its own encryption. Its backup script applies retention and `forget --prune`; do not run that path when the instruction is to preserve every historical snapshot.
- Authorized Codex manual backups may apply the existing 7 daily, 4 weekly, 12 monthly Restic retention with forget/prune. Check offline recovery first. An audit, release or monitoring deployment grants no permission to prune. Preserve the repository, manual tools, offline ZIP and unrelated schedules.
- Set `/etc/dx-youxiang/monitor.env` to the single line `BACKUP_MODE=manual` (root-owned, mode 0600) on manual hosts and keep only `dx-youxiang-backup.timer` disabled and inactive. Missing configuration selects automatic mode. Never infer policy from a failed or stopped timer. Read docs/OPERATIONS.md before monitoring work. Verify three natural scheduled successes without reset-failed.
- After a fresh install or disaster recovery, explicitly inspect `dx-youxiang-backup.timer`; the v0.1.11 installer may have enabled it. Apply the current operator policy only with authorization.

## Change Gates

Run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, shell syntax checks, ShellCheck, `npm audit --omit=dev`, the license audit, SBOM generation, and history/environment scans before a release. Installer changes require a clean Debian 12 remote install from an immutable candidate release; server hot fixes are not release evidence.

## Release And Production

Stable releases use immutable new tags and checksummed assets only after the applicable gates in `docs/TESTING.md` and `docs/RELEASE.md` pass. Never move a published tag, overwrite a release, force-push public history, or operate on a repository other than the explicitly authorized target.

Any production, test-server, DNS, GitHub release, or live-mail mutation requires explicit task authorization. Documentation maintenance is not deployment authorization. Before an authorized production change, perform a fresh read-only audit, verified backup and isolated restore gate, preserve unrelated sites, and maintain an evidence-based rollback plan. DNS cutover always requires separate explicit authorization.
