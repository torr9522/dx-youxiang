# Backup And Restore

This document distinguishes the backup mechanism shipped in v0.1.11 from the operator's current production disaster-recovery policy. They coexist in the repository but are not interchangeable.

## 1. Non-Negotiable Data Boundary

Stalwart 1.0.1 uses a canonical RocksDB store for Data, Blob, and Search state. Accounts, credentials, folders, messages, raw MIME, attachment blobs, flags, identities, Sieve state, delivery queue, and Stalwart-managed DKIM RSA/Ed25519 private state must be preserved together. A file-by-file copy of a running RocksDB directory is not a valid backup.

The application SQLite database uses WAL. Copying only the live main database file can omit committed WAL content. Use the SQLite backup API while writes are quiesced, then require `PRAGMA integrity_check` and `PRAGMA foreign_key_check` on the result.

Application recovery also requires protected configuration and keys:

- Administrator authentication data and application/session encryption secret.
- Stalwart service/management credentials and matching registry configuration.
- Translation-setting decryption material.
- Mailbox mapping, groups, permissions, sessions, domains, settings, and audit data in SQLite.
- Stalwart-managed DKIM private state plus the matching selectors/public-DNS manifest.
- Project systemd units, Stalwart configuration, application environment, mail-site Caddy include, certificate method/material, and mail-specific firewall logic.
- The exact application, Stalwart, private Node runtime, and installer/release checksums used by the backup.

Never print these values in logs or documentation. A backup that has encrypted database values but lacks their decryption key is incomplete.

## 2. Shipped v0.1.11 Restic Mechanism

The public repository still ships this mechanism:

- `deploy/systemd/dx-youxiang-backup.service` runs `/opt/dx-youxiang/current/scripts/backup.sh`.
- `deploy/systemd/dx-youxiang-backup.timer` is scheduled daily at 02:20 with up to 20 minutes randomized delay and `Persistent=true`.
- `scripts/install.sh` installs the service/timer, enables the timer, and starts the service during installation readiness.
- `/etc/dx-youxiang/restic.env` selects the repository and password file. The installer initially creates a local repository under `/var/backups/dx-youxiang`.

`scripts/backup.sh` performs these exact high-level actions:

1. Acquires a non-blocking project backup lock and records prior application/Stalwart service state.
2. Stops `dx-youxiang` and Stalwart when they were active. It does not stop shared Caddy.
3. Runs the matching Stalwart binary's offline `--export` as the Stalwart user, including Blob data.
4. Runs `scripts/sqlite-backup.mjs` to make a consistent application SQLite backup.
5. Captures configuration/systemd/TLS material and a clean Git bundle or source archive. The shipped tar includes broad `/etc/caddy` and `/etc/letsencrypt` trees, so a restore must select project-owned files and must never overwrite unrelated sites wholesale.
6. Restarts only services that were active before the backup.
7. Initializes the encrypted Restic repository if needed, creates a tagged snapshot, then runs `forget --keep-daily 7 --keep-weekly 4 --keep-monthly 12 --prune`.
8. Runs `restic check --read-data-subset=5%`.

Restic provides its own repository encryption. This repository is not a normal ZIP, and a local repository is not an off-host failure domain. `forget --prune` can delete historical recovery points that fall outside retention. Do not run this script when the task requires retaining every historical snapshot.

`scripts/restore.sh <snapshot|latest> <empty-absolute-target>` is intentionally non-destructive. It restores a Restic snapshot into an empty directory and creates a `SHA256SUMS`; it does not import Stalwart, overwrite SQLite, or switch live services. A generated checksum manifest proves file readability at that moment, not application-level recovery.

For an explicitly authorized Restic operation:

```sh
systemctl start dx-youxiang-backup.service
journalctl -u dx-youxiang-backup.service
restic snapshots --tag dx-youxiang
```

Use `restic check --read-data` rather than the scripted 5% subset for a release, destructive-operation, or disaster-recovery gate.

## 3. Current Production Disaster-Recovery Policy

The operator's current production policy is different from the shipped default:

- Backups are executed manually by Codex only under explicit authorization.
- The production `dx-youxiang-backup.timer` is disabled and inactive. Do not re-enable it without new authorization.
- `scripts/backup.sh`, `scripts/restore.sh`, the Restic repository, and all historical snapshots remain present.
- A manual disaster-recovery delivery is one ordinary, single-volume ZIP with no ZIP password and no additional GPG/age layer.
- The ZIP is transferred off-host to the operator's personal system and retained there. It must not remain only on the source server or be uploaded to GitHub/public cloud storage.
- During an authorized manual Restic backup the operator permits the shipped 7 daily, 4 weekly, 12 monthly forget/prune after verifying the off-host recovery copy. Do not remove the repository, offline ZIP or backup/restore tools. Audits and production monitor upgrades do not authorize retention or pruning.
- Set `/etc/dx-youxiang/monitor.env` to the single line `BACKUP_MODE=manual` (root-owned, mode 0600) on manual hosts and keep only `dx-youxiang-backup.timer` disabled and inactive. Missing configuration selects automatic mode. Never infer policy from a failed or stopped timer.
- Other projects' timers and backups are out of scope and must remain unchanged.

No ZIP password does not make the content public. The archive contains real mail, credentials, DKIM private state, and encryption keys; staging directories, archive files, and independent manuals require restrictive local permissions.

## 4. Manual Disaster-Recovery Snapshot

The exact command paths and store layout must be re-audited on the deployed host. Do not infer them from a previous report. Before backup, record the deployed commit/version, `stalwart --version`, supported `--help` options, service state, filesystem capacity, SQLite path/schema, Stalwart store path, configuration paths, timer/cron state, and counts/digests that can be compared without exposing content.

Use the following consistency sequence after creating a preliminary recoverable safety snapshot:

1. Keep shared Caddy and unrelated projects running.
2. Stop only `dx-youxiang`, then Stalwart, after confirming neither service is shared outside this project.
3. Run the matching Stalwart 1.0.1 offline export as its service user. Confirm all exported subspaces/data families and Blob data are present; do not assume a newer documentation command exists in 1.0.1.
4. Use the project SQLite backup helper and validate the copy. Do not copy only `app.db` from an active WAL database.
5. Archive protected application/Stalwart configuration, project systemd units, the mail-specific Caddy include, mail firewall logic, exact release assets/runtime, ownership/mode/ACL/xattr metadata, and a redacted DNS/TLS inventory.
6. Restart Stalwart, then the application, restore their prior state, and verify health/readiness. Do not restart the whole server or shared Caddy.
7. Generate internal SHA-256 manifests. Store Linux trees inside tar archives so UID/GID, modes, symlinks, times, ACLs, and xattrs are not entrusted to ZIP metadata.
8. Place the payload, manifest/metadata, fixed release assets, and two context-free manuals inside one unencrypted ZIP. Keep the external copies of the manuals beside it.

The backup baseline should include counts and stable/digest values for mailbox mappings, Stalwart account IDs, groups/default identity, permissions, folders, messages, unread state, Message IDs, raw MIME, attachments, DKIM state, schema, and software versions. Do not place plaintext passwords, keys, session cookies, message bodies, or private deployment identifiers in public documentation.

## 5. Archive Validation

A deliverable is not complete until all of these pass:

- ZIP structural test and complete extraction to a new protected directory.
- SHA-256 validation of every internal file and a separately recorded final ZIP hash.
- Complete read of every internal tar and large payload, not only a file listing.
- SQLite `integrity_check=ok` and an empty `foreign_key_check` result.
- Expected Stalwart export data families, including Data Store and Blob Store.
- Exact release/tag/commit and release-asset checksum verification.
- Content-level isolated Stalwart import into a new empty store.
- Baseline comparison of accounts, folders, messages, MIME, attachment blobs, flags, permissions, groups, administrator authentication, and decryptable application settings.

A zero-attachment baseline can prove that the restored attachment count remains zero, but cannot substitute for a future recovery test with a real authorized attachment sample.

## 6. Isolated Restore

Never import over a running production store or start a restored queue with external delivery available. Use a separate VM when possible; otherwise use a clearly separate empty directory and network namespace with loopback-only listeners and blocked outbound SMTP.

For the shipped Restic snapshot, first restore to an empty path:

```sh
/opt/dx-youxiang/current/scripts/restore.sh latest /var/lib/dx-youxiang-restore-test
```

For either backup mechanism:

1. Verify the outer archive/repository and all internal checksums.
2. Install the exact compatible application and Stalwart versions from verified immutable assets.
3. Stop the newly installed application and Stalwart before replacing any data.
4. Restore protected application configuration and the consistent SQLite copy with correct ownership/mode.
5. Import the complete Stalwart export into a new empty store using the matching binary; never treat export files as RocksDB files.
6. Restore or reissue TLS as appropriate, preserve the original DKIM private state, and restore only the project Caddy include. Do not overwrite a shared Caddy main configuration.
7. Recreate mail firewall rules using the new server's actual Stalwart UID; do not copy an old numeric UID blindly.
8. Start Stalwart and the application on isolated listeners, schedule the required Stalwart account reindex, and run content/security acceptance.
9. Confirm `dx-youxiang-backup.timer` state. The v0.1.11 installer enables it; under the current policy disable only this project timer after installation.

Do not use `systemctl disable --now '*.timer'`. Monitoring, Certbot, certificate retry when still needed, and unrelated project timers must remain untouched.

## 7. Legacy Project-Identity Migration

The guarded one-time migration from the former project identity remains a separate workflow. Install the matching Dx Youxiang release, restore the encrypted snapshot only into an isolated staging directory, and run:

```sh
MIGRATION_CONFIRM=restore-into-dx-youxiang \
  /opt/dx-youxiang/current/scripts/migrate-legacy.sh \
  /absolute/path/to/restored/staging-directory
```

The migration rejects inconsistent SQLite, an empty Stalwart export, unsafe archive paths, a mismatched domain, and incomplete protected credentials. It starts `dx-youxiang-backup.service` for a pre-migration encrypted snapshot, so its retention/prune behavior must be authorized under the active policy. It then imports into a new empty store, schedules account reindexing, preserves installer-created rollback material, restores the intended application database/administrator authentication data, rotates the backend service credential/session secret, and rewrites installer-owned certificate/listener paths. It never sources an archived environment file. Script success still requires the full content comparison; keep rollback material until that comparison passes.

## 8. New-Server Cutover

Recovery is proved before DNS changes:

1. Keep public mail ports and external SMTP delivery closed during import and validation.
2. Compare the restored baseline at content level and verify administrator/mailbox login, group identity, permissions, Inbox/Junk/Sent/Drafts, search, attachments when samples exist, translation-key decryption, DKIM state, TLS, and database integrity.
3. Update only the mail host A record when authorized. Keep MX targeting the same hostname, update SPF to the new address, preserve DKIM selectors/public keys, request matching PTR, and verify forward-confirmed reverse DNS.
4. Keep the mail hostname DNS-only at the DNS provider. Do not add AAAA without a complete IPv6/PTR/mail/firewall path.
5. Monitor both old and new paths through TTL convergence. Mail accepted after a cutover must be reconciled before rollback; DNS changes do not merge stores.

## 9. Known Installer/Policy Difference

The public v0.1.11 installer still installs, enables, and starts the daily backup mechanism. That is source truth. The currently maintained production policy keeps its project-specific timer disabled. This documentation records the difference; it does not modify installer behavior.

Every reinstall or new-server recovery must therefore inspect:

```sh
systemctl is-enabled dx-youxiang-backup.timer
systemctl is-active dx-youxiang-backup.timer
systemctl list-timers --all
```

Apply the operator's current policy only to `dx-youxiang-backup.timer`. Preserve manual scripts, the Restic repository, monitoring/certificate timers, and every unrelated project's backup schedule.
