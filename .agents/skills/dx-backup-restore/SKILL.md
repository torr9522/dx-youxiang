---
name: dx-backup-restore
description: Create, verify, restore, and migrate Dx Youxiang Restic or manual ZIP backups using Stalwart export and consistent SQLite backup without copying live RocksDB.
---

# Dx Backup Restore

Use before destructive work, upgrades, server migration, or disaster-recovery testing.

## Inputs

Require explicit authorization, enough protected staging space, the deployed version, the selected Restic or manual-ZIP policy, and an explicit empty restore target. A migration/destructive gate also requires an off-host copy in a second failure domain.

## Workflow

1. Read `docs/BACKUP_RESTORE.md`; audit actual paths, installed Stalwart commands/version, timer/cron state, service sharing, account/group/message/attachment counts, content digests, and source HEAD without exposing secrets.
2. For the shipped Restic mechanism, run `scripts/backup.sh` only when its 7-daily/4-weekly/12-monthly `forget --prune` behavior is authorized. It stops the application and Stalwart, performs offline Stalwart export, uses the SQLite backup API, restores prior service state, and reads 5% of repository data.
3. For the current production policy, make an operator-authorized manual ordinary ZIP with no ZIP password or extra encryption layer. Keep automatic scheduling disabled. The existing retention/prune policy is allowed within authorized manual backups after off-host recovery verification. For a ZIP capture or an upgrade with no cleanup authorization, preserve historical snapshots. Include Data/Blob state, keys/configuration, fixed release assets, Linux metadata, manifests, and two context-free recovery manuals, then transfer it off-host.
4. Run a complete archive read and SHA-256/SQLite checks. Use `restic check --read-data` for a Restic gate. Extract into a new protected directory, import Stalwart into a new empty isolated store with external SMTP blocked, and compare account IDs, groups, folders, messages/MIME, attachments, flags, permissions, login state, DKIM, decryptable settings, and readable bodies.
5. Report a separate fresh Debian 12 restore as `PENDING` unless it actually ran. Do not infer it from a same-host namespace restore.

## Safety And Acceptance

Never copy running RocksDB as a valid backup, restore over a live instance, enable queue delivery in an isolated test, log secrets, upload the manual ZIP to GitHub, or call a local-only repository off-site. Do not re-enable `dx-youxiang-backup.timer`, delete history, or alter other projects' schedules without explicit authorization. Pass only after content-level isolated restore; if any irreplaceable item differs, prohibit reinstall/cutover and report the mismatch.
