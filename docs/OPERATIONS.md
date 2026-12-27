# Operations

## Services

```sh
systemctl status stalwart dx-youxiang caddy
journalctl -u dx-youxiang -u stalwart -u caddy --since today
systemctl list-timers 'dx-youxiang-*'
```

Application logs contain operational metadata only. Do not raise logging in a way that records request bodies or mail content.

## Health and backup policy

The monitor is a five-minute systemd oneshot. Its first run is scheduled five minutes after boot. Check the last service result, the timer trigger and each journal entry together. A successful run normally leaves the service inactive. A failed run does not stop the next timer activation.

```sh
systemctl list-timers --all dx-youxiang-monitor.timer
systemctl show dx-youxiang-monitor.service -p Result -p ExecMainStatus -p ExecMainStartTimestamp
journalctl --utc -u dx-youxiang-monitor.service --since '30 minutes ago' --no-pager
systemctl show dx-youxiang-backup.timer -p UnitFileState -p ActiveState -p NextElapseUSecRealtime
```

The root-owned `/etc/dx-youxiang/monitor.env` (0600) accepts a single line. This file is parsed as data. The monitor never changes the timer or invokes a backup.

- `BACKUP_MODE=manual` is required for the maintained production deployment. Only a loaded, disabled and inactive project backup timer passes. Backup and restore scripts must be executable with protected ownership and paths. No daily snapshot is expected.
- `BACKUP_MODE=automatic` is the public installer default when the file is absent. A loaded, enabled and active project timer, the correct target, a future schedule and a successful last service exit within the 26-hour window are required. Missing execution evidence after reboot can cause a failed check until the next successful job. An invalid mode fails closed.

Use the private Node runtime for `scripts/monitor.mjs` through `scripts/health-check.sh`. PORT in app.env is mandatory. The web checks require HTTP 200 and the expected JSON. Readiness includes SQLite quick_check, JMAP, free space and a local certificate check. A separate authenticated loopback GET to `/jmap/session` validates the core Session fields and rejects redirects. Credentials stay in process memory. The monitor checks Stalwart listeners and the exact project nftables output chain, service UID, rule order, port set, actions, inbound marker and absence of a temporary input gate. External firewalls, public certificate presentation, successful delivery, queue health and data recoverability still require separate verification.

Subprocesses default to three seconds. The wrapper allows 50 seconds plus three seconds of termination grace and the service has a 60-second start limit. Ordinary completed checks report a consecutive failure count under /run and a RECOVERED event after the next success. A forced timeout or boot may interrupt/reset that volatile counter. Use journal for durable evidence. There is no external notification channel. Avoid adding an OnFailure delivery dependency on the mail service being monitored.

## Capacity

The journal reports allocated MiB, available MiB, available percentage and inode use. Shared mail/application filesystems are counted once. Separate devices are assessed independently. Available space at or below 512 MiB or below 15% is critical, as is inode use at or above 95%. The monitor warns below 20% or 1024 MiB available, or at 85% inode use. Warnings alone do not fail the unit. Readiness thresholds are unchanged.

A whole-host audit found retained rollback trees, prior releases, duplicate runtime distributions, journal storage and caches dominated allocation. Live mail and the deduplicated backup repository were small by comparison. Detailed inventories belong in protected operator records. Repeat df, allocated-block du on one filesystem, inode, reserved-block and deleted-open-file checks before any decision. Parent directories overlap. WAL preallocation, metadata, logs and compaction make RocksDB allocation different from logical MIME sizes. Never remove live store files or treat a retained backup as disposable.

## Certificate renewal

Certbot owns ACME. Its deploy hook atomically replaces the shared certificate and calls Stalwart's `ReloadTlsCertificates` action, which does not interrupt existing connections, then reloads Caddy. The `dx-youxiang-certificate-retry.timer` exists only while initial issuance has not succeeded and disables itself after success; it records and honors an ACME `retry after` time without contacting the CA early. `certbot.timer` owns all later renewals. Do not enable Stalwart ACME or Caddy automatic HTTPS for the same hostname.

`/etc/dx-youxiang/certificate.env` records both the selected `ACME_MODE` and exact `ACME_DIRECTORY`. The initial issuance script refuses a mismatch. Certbot records the issuance server in its renewal lineage, so normal renewal remains in the selected environment. For a production certificate, `certbot renew --dry-run` uses Let's Encrypt staging for the simulation; add `--run-deploy-hooks` when specifically validating the deployment hook. Never add Let's Encrypt staging roots to the general system or browser trust store.

`/var/lib/dx-youxiang/smtp-inbound.enabled` is the root-only readiness marker for public SMTP. The initial certificate workflow creates it only after `/readyz` and an encrypted Restic snapshot pass, then reapplies the project firewall without the temporary inbound gate. If the marker is missing after a restore, public SMTP remains closed until the same checks are completed again.

## Backup Scheduling

The v0.1.11 installer enables the daily `dx-youxiang-backup.timer` and runs an initial Restic backup. `scripts/backup.sh` stops the application and Stalwart, exports Stalwart offline, backs up SQLite, creates an encrypted Restic snapshot, applies 7-daily/4-weekly/12-monthly retention with `forget --prune`, and reads 5% of repository data.

Production uses authorized Codex manual backups only. During a separately authorized manual Restic backup the existing retention and prune policy may run after verifying the off-host copy. Disk investigation and monitor upgrades grant no cleanup permission. Preserve the repository, tools and operator's offline ZIP. Keep all other schedules intact.
