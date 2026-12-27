# Dx Youxiang v0.1.11

## Monitoring repair

- Explicit manual backup mode accepts a disabled, inactive backup timer and requires executable protected tools. Automatic mode checks scheduling and recent execution evidence.
- The authenticated loopback JMAP Session probe rejects redirects, errors and malformed responses. The monitor validates actual Stalwart listeners and the ordered project nftables contract.
- Storage diagnostics include allocated and available MiB, free percentage, inode use and shared-device detection. The 512 MiB and 15% readiness boundaries are unchanged.
- Root-run scripts have restricted permissions. Individual checks and the service have timeouts. Completed cycles log consecutive failures and recovery.
- Updated affected dependencies and the bootstrap version. No schema, mail data or Stalwart configuration migration is required.

## Operator action

Set `/etc/dx-youxiang/monitor.env` to the single line `BACKUP_MODE=manual` (root-owned, mode 0600) on manual hosts and keep only `dx-youxiang-backup.timer` disabled and inactive. Missing configuration selects automatic mode. Never infer policy from a failed or stopped timer.

Read docs/UPGRADE.md and docs/OPERATIONS.md before deploying. Install the updated monitor units and check three natural timer activations. The generic upgrader invokes offline backup, retention and service operations. Do not use it during a no-restart or no-prune deployment. Per-host disk inventory remains private.
