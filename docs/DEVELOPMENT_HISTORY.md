# Development History

This record is derived from the preserved Git history. It does not invent work that is absent from commits.

## Original Candidate Baseline

- `44475ed` prepared the first `0.1.0` acceptance candidate with the Chinese administrator UI, Stalwart integration and native deployment assets.
- `d6b050f` made the ACME HTTP challenge reachable through Caddy.
- `3a71f8d` corrected shell-safe certificate deploy-hook behavior.
- `34fac23` added backup retention and stable checksum behavior.
- `ae3dd4a` added a Git source bundle to encrypted backups.

## Inbox Defect Series

- `e1c3286` preserved the SQLite mailbox ID when Stalwart Inbox statistics are merged into UI rows. Before this, the Stalwart internal Inbox ID replaced the numeric route ID and produced `NaN` in inbox requests.
- `072da9b` restricted message query/search/pagination to the account's Inbox. Earlier queries included Junk and made totals disagree.
- `08e2ed6` added pagination-state regression coverage, including mailbox changes and stale-request isolation.

## Dx Youxiang Preparation

- `dfb8b3f` renamed the application identity, changed the mailbox password policy to 6-256 characters without composition rules, pinned the development toolchain, removed known dependency advisories and regenerated the SBOM.
- `7993594` added the checksum/attestation-verified native release installer, fresh/Caddy-coexist deployment, private Node runtime, firewall ordering, lifecycle scripts, log rotation and release-asset builder.
- `6919075` added project Skills and the context-free handover knowledge base.
- `a8f89cf` added guarded legacy-data migration, service-credential rotation and Stalwart account reindexing.
- `8275a8c` made the public bootstrap command work on minimal Debian installations without `curl`, `wget` or CA certificates.

## Clean-install Candidate Failures

- `v0.1.0-rc.1` could not start on the newly reinstalled minimal Debian image because the public bootstrap command assumed `curl` already existed. `8275a8c` fixed the bootstrap command and produced `v0.1.0-rc.2`.
- `v0.1.0-rc.2` reached Stalwart setup but its installer wrote `/etc/stalwart/config.json` before the first service start. Stalwart 1.0.1 enters bootstrap mode only when this registry file is absent, so `x:Bootstrap/set` correctly returned `This operation is only allowed in bootstrap mode`. The next candidate removes the premature file creation, refuses to overwrite an existing registry, and adds a regression test for the documented startup order.
- `v0.1.0-rc.3` confirmed that Stalwart bootstrap completed, then failed because it ran `seed-domain.mjs` before the application had created the SQLite schema. The next candidate starts the application, waits for `/healthz` to confirm its canonical `AppDatabase` migration completed, and only then seeds the default domain. This avoids a duplicate schema implementation in the installer.
- `v0.1.0-rc.4` completed a clean installation and trusted certificate issuance. Its first protected legacy migration then failed before any data swap: the archive-path AWK expression had invalid syntax, and Stalwart could not traverse the root-only temporary directory containing its import configuration. The candidate instance was restarted and passed every health check. The next candidate uses a tested AWK policy file, a dedicated root/Stalwart import directory separate from extracted secrets, and automatic service/data rollback on migration failure.
- `v0.1.0-rc.5` completed a clean installation, but its protected migration exposed a second traversal boundary before any data swap: although the generated import configuration was readable, Stalwart was still asked to read the export directly from the root-private restored-backup directory. The next candidate copies the export into the dedicated Stalwart-only import area, imports that staged copy, and removes incomplete candidate stores on failure.
- `v0.1.0-rc.6` completed a clean installation and imported all 23 Stalwart subspaces from a restored export whose numeric owner mapped to another system account. The post-swap check then ran before the Node process had opened its listener, so the safety trap rolled the candidate instance back and restored all seven health checks. The next candidate waits for `/healthz` with a fixed timeout before applying the full readiness gate.
- `v0.1.0-rc.8` reached production ACME after automatically installing and starting every core component, but Let's Encrypt rejected the sixth certificate for the same exact identifier set during its seven-day window. This exposed two installer defects independent of the external limit: operational timers were enabled after the certificate command, and readiness accepted the self-signed bootstrap certificate based only on lifetime. The next candidate enables timers before ACME, adds bounded initial-issuance retry, and requires a non-self-issued hostname-matching certificate for readiness.
- `v0.1.0-rc.9` completed a remote clean installation through the trusted-certificate gate. It preserved all operational timers on ACME failure, rejected the bootstrap certificate from readiness, and passed administrator, mailbox isolation, IMAP switch, SMTP receive-only, backup/import and reboot tests. Debian 12's Certbot 2.1.0 masked the underlying exact-set limit with a known Python 3.11 `AttributeError`; its debug log still exposed the authoritative `retry after` response. The following candidate records that time and skips early ACME requests while retaining automatic recovery.
- `v0.1.0-rc.10` records the authoritative ACME retry window and performs local no-op checks until it expires. A production-readiness review then found that Stalwart could bind public SMTP while the bootstrap certificate was still active. The next candidate adds a reboot-persistent inbound SMTP gate and opens it only after trusted readiness and an encrypted backup exist; existing-Caddy installs also use one dedicated top-level include.

The rename does not intentionally alter APIs, the database schema, Stalwart account IDs, mailbox credentials, or existing mail. It changes the administrator cookie name, so browsers sign in again once.

## Phase 1.7 Translation And Routing

- Translation provider work is limited to two concurrent requests per process. Independent chunks can run in parallel, while duplicate requests for the same account/message/configuration share one in-flight operation.
- A bounded private-provider benchmark used eight synthetic, non-sensitive email samples and three runs per model. The existing configured model measured 17,047 ms average, 15,413 ms P50 and 28,126 ms P90; the selected candidate measured 7,519 ms average, 7,097 ms P50 and 8,847 ms P90. Both passed the three quality suites. These are provider-specific observations, not public defaults; new installations remain unconfigured.
- The translation prompt/cache version is `email-text-v3`. Lowercase hyphenated words such as `non-sensitive` remain translatable, machine identifiers and written calendar dates remain protected, and incomplete node maps are rejected and retried within the existing bounded attempt count.
- React Router browser history replaces the previous view-state navigation. Inbox, mailbox, message, mailbox-management and settings routes have stable URLs; direct authenticated deep links, safe post-login restoration, back/forward navigation and a scoped server-side SPA fallback are covered by regression tests.

## Phase 1.8 Mailbox Users And Sending

- The existing login entry accepts either the administrator name or a full mailbox address. Mailbox credentials are verified by Stalwart, then bound to an isolated role/session and rechecked against the external-login switch on every request.
- Each mailbox keeps receive enabled while external login and sending remain independent and disabled by default. Stalwart permissions enforce the same matrix for web, IMAP, SMTP AUTH and JMAP submission.
- Mailbox webmail adds Inbox, Sent, Drafts, compose, reply, reply-all, forward and account-scoped attachments. The backend derives From and submits with the mailbox user's own Stalwart credential.
- Stalwart exposes IMAPS 993, Submission 587 STARTTLS and Submissions 465 TLS. AUTH is unavailable on 25 by default, authenticated senders must match, and the host firewall permits direct outbound TCP 25 only for Stalwart.
- A controlled Gmail direct-delivery acceptance used JMAP EmailSubmission and Stalwart's direct MX route. Gmail returned `250 2.1.5 OK`, and the received headers reported SPF, DKIM and DMARC passing. The message was placed in Spam, so the result proves authenticated SMTP acceptance but not established sender reputation or Inbox placement.

## Administrator Compose Permission Repair

- The v0.1.5 workspace rendered compose/reply/forward only when `isAdmin` was false, so an administrator lost the webmail actions even when the selected mailbox had `emailSend=true`.
- The v0.1.5 upload, draft and submission routes also accepted only a mailbox-user session. The repair introduces an explicit administrator service-identity path while retaining the mailbox-user credential path.
- Both roles now depend on the current selected mailbox `emailSend` value. The backend fixes the target account and From identity from SQLite on every request, rejects cross-mailbox and disabled-mailbox attempts, and records the real actor separately from the sending mailbox.

## Phase 1.9 Junk Mail Management

- RFC 8621 defines `$junk` as definitely spam and `$notjunk` as definitely legitimate. Stalwart 1.0.1 exposes the standard `junk` and `trash` mailbox roles, places delivery-classified spam in Junk and trains its classifier from JMAP keyword updates.
- Dx 邮箱 discovers standard folders by role, queries Junk on the server and never infers spam from message content. Manual report and restore operations update mailbox membership plus the standard keywords without copying or reconstructing a message.
- Junk deletion moves the original Email to Trash. Batch actions are limited to the current 50-message page, prevalidate ownership under the server-resolved account and return per-ID partial failures.
- Junk routes retain folder context through refresh and browser history, while the existing safe HTML, CID, remote-image consent, translation and attachment paths remain shared.

## Phase 2.0 Webmail Read Performance

- `a834562` separated message-list loading, ready, error and empty states and kept administrator domain loading outside Inbox initialization.
- Administrator startup now reads the SQLite mailbox mapping first, starts the selected Inbox/folder reads without waiting for all-mailbox JMAP statistics, and merges those statistics later.
- Manual refresh no longer reloads all mailbox rows and statistics. It refreshes only the selected message page and folder state while preserving known values for other mailboxes.
- A 96-entry browser-memory LRU scopes lists, folders and details to one session generation, role and numeric mailbox mapping. It performs stale-while-revalidate reads, exact request deduplication and mutation/session invalidation without persistent storage or a new dependency.
- Pending mailbox/folder state updates selection immediately while list identity remains explicit, so slow networks never label an old Inbox list as Junk or show one mailbox's rows under another mailbox.

## v0.1.9 Mailbox Group Management

- `036e809` added the SQLite schema, migration, API, authorization, ordering, mailbox assignment, and deletion-mode contracts. Groups solve administrator-side organization of growing address lists without changing the mail model: a group is SQLite metadata, never a Stalwart Mailbox or JMAP folder.
- The migration adds `mailbox_groups` and `mailboxes.group_id`, creates exactly one initial `dx` group when no system default exists, and transactionally assigns existing rows. The stable identity is `is_system_default=1`, not the display name. Database constraints/triggers and API checks keep that identity unique, fixed at sort position zero, and protected from deletion, demotion, or movement while still allowing rename.
- Ordinary groups have unique trimmed names, persisted positive sort positions, drag ordering, and accessible move-up/move-down controls. Ordering is validated as a complete, duplicate-free ordinary-group set and written transactionally.
- Single creation, numeric-range creation, and custom-line creation accept a validated group ID and otherwise resolve the system default. Existing duplicate mailboxes remain skipped; selecting another creation group never moves an existing account.
- Moving a mailbox updates only `mailboxes.group_id`. It preserves the address, immutable Stalwart account ID, credentials, receive/login/send permissions, folders, messages, flags, MIME, and attachments.
- Group deletion has three explicit modes: move all members to a selected group in one SQLite transaction, move them to the stable system default in one SQLite transaction, or permanently delete the group and its mailbox accounts. The destructive mode requires a fresh server-generated membership digest and typed `DELETE <count>` confirmation.
- SQLite cannot make Stalwart deletion atomic. The destructive mode therefore locks the group against membership changes, rechecks its digest, invokes the existing complete mailbox deletion flow one account at a time, stops on the first upstream/cleanup failure, and retains the group plus a reported retryable remainder. It deletes the group only after no members remain.
- Repeated startup is idempotent, including after the default group is renamed. The additive schema remains compatible with v0.1.8: old application code ignores group metadata, while triggers assign its legacy inserts to the stable default. Rollback does not require removing the group schema.
- `ad60360` integrated groups into the existing three-column workspace and mailbox-management page without rewriting the workspace. Collapse state, counts, rename/order controls, create-in-group defaults, mailbox movement, and all three deletion choices reuse existing APIs, error handling, and account rows.
- Group metadata is a lightweight administrator-only SQLite request. Rename, reorder, collapse, and movement do not join Inbox initialization, refetch JMAP mail, or clear unrelated message bodies. The v0.1.8 96-entry memory LRU, 10-second freshness, five-minute stale window, SWR, request deduplication, session/account isolation, and precise mutation invalidation remain intact.
- Automated release acceptance recorded 154/154 Unit and Integration tests passing, including migration/backfill, idempotence, default protection, authorization, ordering, grouped single/batch creation, movement, stale deletion snapshots, all three deletion modes, partial Stalwart failure, SQLite rollback, cache invalidation, and grouped-sidebar behavior.
- Real Chromium desktop/mobile acceptance on the test deployment covered the grouped sidebar, creation, ordering, movement, ordinary-user isolation, and destructive/non-destructive deletion with isolated test accounts. `331a3c1` finalized the v0.1.9 release documentation and version metadata; the annotated `v0.1.9` Stable tag resolves to that commit. The production upgrade used the additive migration, backfilled existing mailbox mappings to the default group, and completed non-destructive acceptance without changing Stalwart 1.0.1 or mail content.

## v0.1.10 Mailbox Note Editing

- The database and creation flow already had `mailboxes.note`, but the management page exposed it only as read-only text. A dormant edit route also updated Stalwart's account description, which was unnecessary for an application-only note and crossed the intended data boundary.
- v0.1.10 keeps the existing SQLite column and removes the Stalwart write from note editing. The strict administrator-only, CSRF-protected `PATCH /api/mailboxes/:id/note` accepts only `note`, applies the same trim/500-character rule as creation, stores whitespace-only input as the existing empty string, and returns the latest SQLite row.
- Audit entries identify the action and numeric mailbox target and record only whether the note was cleared. Note content, credentials, account IDs, and message data are not written to audit details.
- The existing note cell is the desktop edit affordance, with explicit save/cancel, Enter/Escape, a busy lock, and failure retention. Narrow screens reuse the existing compact Modal component. React text rendering keeps HTML-like content inert, and the action column remains unchanged.
- A small session-scoped mailbox-metadata coordinator records save generations and reconciles list responses. It updates a mounted mailbox sidebar and prevents requests started before a save from restoring an old note; session replacement, logout, and 401 discard its state. The 96-entry mail-read LRU and JMAP data remain independent.
- Search continues to use SQLite `mailboxes.note`. The current result updates immediately, is removed when it no longer matches, and is reloaded from the server so a new note matches while the replaced note does not.
- Regression coverage expanded from the v0.1.9 baseline to 162 tests covering creation/edit normalization, clear, search replacement, authorization, CSRF, invalid IDs, overlength/unknown fields, field isolation, audit redaction, Enter/Escape, failed-save retention, duplicate-submit prevention, mobile UI, XSS-as-text, and stale-response protection, while retaining group/deletion/first-load/cache/role tests.
- The feature has no SQLite migration, dependency addition, Stalwart change, mail-data operation, DNS/Caddy/firewall change, or global runtime upgrade. Stable release, test-server acceptance, and production acceptance remain evidence-based operational gates rather than being inferred from unit tests.

## v0.1.11 Monitoring

The old health check treated every disabled backup timer as a failure. Operators using manual backups could no longer distinguish a healthy site from a new incident by service status alone. A second probe treated JMAP discovery redirects as success. The monitor now separates backup policy and tools, validates an authenticated Session directly, and checks the project nftables rules, process identity and storage counters. The wrapper and service bound run time. The deployment paths protect root-run scripts from application-group writes.

The disk audit identified rollover logs, retained rollback assets and duplicated runtimes as significant consumers. It did not authorize cleanup. Site inventories and backup details remain private. Monitoring does not replace restore tests, external delivery probes or off-site alerting.
