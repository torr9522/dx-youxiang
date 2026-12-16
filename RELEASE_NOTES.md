# Dx Youxiang v0.1.10

This stable patch release completes mailbox-note management without changing the existing three-column design, mail-account model, database schema, or Stalwart data.

## Mailbox note editing

- Administrators can click the existing note cell or `添加备注` to edit or clear a note.
- Desktop uses inline save/cancel controls. Enter saves and Escape cancels. Narrow screens use the existing compact modal style without adding an action-column icon.
- Creation and editing share the same trimmed 500-character rule. Empty or whitespace-only input is stored as the existing canonical empty string.
- Successful saves update the visible result immediately. New note text is searchable and replaced text stops matching after the next list result.

## Security and data boundaries

- `PATCH /api/mailboxes/:id/note` is administrator-only, CSRF-protected, accepts only `note`, and returns the latest SQLite mailbox row.
- Note changes are SQLite-only. They do not update Stalwart account descriptions or touch account IDs, addresses, groups, permissions, mail, MIME, folders, flags, or attachments.
- Audit entries contain the administrator action, target mailbox ID, timestamp, and clear/non-clear state without logging note content.
- Notes render as ordinary React text. Oversized input, unknown fields, invalid IDs, ordinary users, missing CSRF, and expired sessions are rejected.

## Cache and regression safety

- A session-scoped mailbox-metadata generation guard prevents a list request started before a save from restoring the old note; it is cleared on session replacement, logout, and 401.
- The existing 96-entry mail-read LRU, SWR, request deduplication, session/account isolation, mailbox groups, creation, movement, and deletion flows remain unchanged.
- Automated coverage includes edit, clear, search replacement, persistence contract, keyboard actions, API failure, duplicate-submit prevention, mobile UI, XSS-as-text, field isolation, authorization, and stale-response protection.
- Real test-server and production acceptance, backup/restore evidence, release-asset verification, and protocol/site checks remain mandatory release gates and are not inferred from local tests.
