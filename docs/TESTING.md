# Testing And Acceptance

## Local Gates

Run `npm ci`, lint, both TypeScript checks, Vitest, production build, ShellCheck, shell syntax checks, production dependency audit, full dependency review, license audit, SBOM generation, Gitleaks history scan, and explicit real-domain/IP/mailbox/key/database/mail scans.

The CycloneDX gate must verify that `react`, `react-dom`, Stalwart, the private Node.js runtime, Caddy and Cosign are present with the versions and digests pinned by the installer. Do not replace a previously complete SBOM with an npm-only graph.

Tests must cover administrator/mailbox authentication, role-bound sessions, CSRF, positive numeric route IDs, mailbox account binding, folder list/search/pagination, detail/attachment/translation ownership, send permission, user-authenticated JMAP submission, administrator service-identity submission, sender spoof rejection, open relay, HTML sanitization, six-character mailbox passwords and shorter rejection. Junk coverage must include role-based folder discovery, server-side `Email/query`, `$junk`/`$notjunk` patches, Inbox/Junk/Trash membership, missing and cross-account IDs, JMAP partial failures, exact batch counts, current-page selection, unread refresh and Junk route history. The compose matrix must cover both roles with sending enabled and disabled, administrator mailbox switching, permission changes during an existing session, and direct API attempts with forged mailbox, account and From identities.

Phase 1.7 routing regression includes top navigation, mailbox and message URL changes, browser back/forward, direct message URLs, authenticated deep-link restoration, rejection of external return URLs, legacy settings routes, invalid mailbox/message states, list scroll restoration, JSON API 404 responses and the scoped SPA fallback. Translation regression includes concurrency limits, in-flight deduplication, cache timings, prompt-version invalidation, mixed-language and ordinary hyphenated words, protected identifiers, complete node mapping and bounded retries for incomplete output.

Phase 2.0 performance regression covers lightweight mailbox mapping, Inbox independence from administrator statistics/domains, current-mailbox-only refresh, immediate pending folder/mailbox feedback, stale-list isolation, session/role/mailbox/folder/query/page cache keys, logout/401 cleanup, bounded LRU eviction, concurrent request deduplication, mutation invalidation and obsolete in-flight result rejection. Browser acceptance records cached display time separately from network revalidation time and repeats normal, +100 ms, +350 ms and +1000 ms latency cases.

Mailbox-group regression covers idempotent v0.1.8 backfill, the unique/renameable/protected system default, name validation, complete ordering, grouped single/range/custom creation, movement that changes only `group_id`, administrator-only APIs, stale membership digests, typed destructive confirmation, partial Stalwart deletion failure, SQLite rollback, all three deletion modes, collapse/expand, drag sorting, button sorting, and exact cache invalidation. The v0.1.9 release baseline recorded 154/154 Unit and Integration tests passing; rerun the current suite instead of inheriting that historical result.

Mailbox-note regression covers the existing creation field, the shared trim/500-character rule, administrator-only strict updates, CSRF, invalid IDs, unknown fields, clearing, search replacement, field isolation, audit redaction, text-only XSS handling, desktop Enter/Escape and explicit controls, narrow-screen modal editing, duplicate-submit prevention, failed-save retention, and mailbox-metadata generation guards. Browser acceptance must verify refresh/re-login/group-switch persistence and widths 320, 375, 390, 430, 768, 1280, 1440, and 1920 without body-level horizontal overflow.

## Clean Install Gate

Start with newly installed Debian 12 AMD64. Use an immutable build and the formal installer; do not patch the server. Verify systemd enablement, reboot recovery, Caddy, trusted HTTPS, SMTP 25 STARTTLS, 587 STARTTLS, 465 TLS, IMAPS, `/healthz`, `/readyz`, the installer's default backup-timer behavior, log rotation, disk threshold and Stalwart-only outbound SMTP. If the target follows the current manual-backup policy, separately verify that only `dx-youxiang-backup.timer` is disabled after the initial installer backup; that policy state is not the installer-default test expectation.

Create two real mailbox accounts with distinct account IDs. Verify unified login, all four external-login/send states, Inbox/Sent/Drafts/Junk, compose/reply/forward/attachment, JMAP and SMTP submission, sender matching, queue status, IMAP, rapid A/B switching and direct cross-account API rejection. Deliver a safe synthetic normal message and, when supported by the deployed filter, an official spam-test sample. Verify automatic Junk membership separately from manual report/restore, unchanged Email/MIME/attachment digests, Trash-safe deletion and cleanup of all synthetic accounts and data. Existing IMAP connections may persist after disabling; new authentication must fail.

Use an authorized independent Gmail or Outlook account for at least one real inbound delivery. Verify outbound delivery only to an explicitly authorized recipient, record the queue state and remote SMTP response, and inspect the received message's authentication headers. Open-relay tests must use controlled addresses and must not emit mail to third parties.

## Recovery Gate

Test both mechanisms according to their actual contract:

- Restic path: create an encrypted snapshot, account for retention/prune behavior, run a full `restic check --read-data`, restore into an empty directory, import into an isolated store, and compare content.
- Current manual disaster-recovery path: create one unencrypted-at-the-ZIP-layer ZIP, verify its SHA-256, full archive read, clean extraction, internal manifests/tars, SQLite integrity, complete Stalwart Data/Blob import, protected keys/configuration, and content baseline. Do not upload it to GitHub.

For either path compare account IDs, groups, mailbox/folder/message/attachment counts and digests, bodies, read flags, permission/external-login state, DKIM state, decryptable settings, and administrator access. A checksum-only restore or same-directory RocksDB copy is insufficient. A fresh Debian 12 VM exercise and an isolated store/namespace exercise must be reported separately; unavailable fresh-host evidence remains `PENDING`.

Any unavailable external test is `PENDING`, never `PASS`.

## Monitoring regression

Run `npm test -- tests/monitor.test.ts`. Cover both policies, missing tools and unsafe paths, invalid ports, command timeouts, failed or stale jobs, Session HTTP and schema failures, low space and inode use. Use synthetic nft JSON for missing, misordered, wrong-direction, wrong-UID, wrong-port, wrong-action and residual-gate failures. Never inject actual firewall or disk faults on shared hosts. On a dedicated test deployment verify a scheduled failure with an automatic policy and disabled timer, then set the authorized manual policy and observe recovery plus three consecutive successful natural activations. Check item logs and exit statuses. Do not clear failure history.
