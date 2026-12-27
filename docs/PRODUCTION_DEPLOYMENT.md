# Production Deployment

Production deployment begins only after the intended immutable Stable release passes its applicable clean-install, migration, security, browser, protocol, and recovery gates. The current Stable baseline is v0.1.11; future deployments must verify the then-current release rather than treating this version as permanent.

1. Repeat the read-only host audit; do not reuse stale results. Inventory all websites, ports, Caddy includes, Node runtimes, firewall rules, timers, backups, resource limits and outbound SMTP users.
2. Capture health evidence for every existing site. Back up Caddy and relevant system configuration.
3. Install the stable GitHub Release in coexist mode. Do not reinstall the host, replace global Node.js, overwrite Caddy, or change existing application code/databases.
4. Validate then reload Caddy. Recheck every existing site and its certificate.
5. Establish the explicitly authorized backup policy, disk/log thresholds and NTP. For the current production policy, create and content-verify a manual ordinary ZIP disaster-recovery archive, transfer it off-host to the operator, apply retention only during authorized manual backups, and keep only `dx-youxiang-backup.timer` disabled. A local-only Restic repository is not an off-host backup.
6. Restore migration data on non-public/internal listeners and compare all identities and content before opening mail ports.
7. Perform the final consistent sync during a receive freeze as described in `docs/MIGRATION.md`.
8. Report source/target status, final sync, backup, TLS, exact A-record change and rollback plan. Wait for explicit user authorization before DNS mutation.
9. After cutover, monitor both servers for cached delivery and reconcile late mail before retiring the old host.

Production is never a permitted target for the OS reinstall tool.

The v0.1.11 installer enables the project backup timer even though the current production policy disables it. After install/restore, inspect its exact state and change only that unit when authorized. Do not disable monitor, Certbot, certificate-retry, shared, or other-project timers. Any production action requires explicit scope-specific authorization; a documentation or development task grants none.

Set `/etc/dx-youxiang/monitor.env` to the single line `BACKUP_MODE=manual` (root-owned, mode 0600) on manual hosts and keep only `dx-youxiang-backup.timer` disabled and inactive. Missing configuration selects automatic mode. Never infer policy from a failed or stopped timer.
