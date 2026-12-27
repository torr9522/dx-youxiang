import { describe, expect, it } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFileSync, chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { command, firewallOk, jsonProbe, policyOk, portOf, protectedPath, readMode, recordResult,
  storage, validSession } from "../scripts/monitor.mjs";

const manual = { LoadState: "loaded", Triggers: "dx-youxiang-backup.service",
  UnitFileState: "disabled", ActiveState: "inactive" };
const now = Date.now();
const automatic = { ...manual, UnitFileState: "enabled", ActiveState: "active",
  NextElapseUSecRealtime: new Date(now + 100000).toUTCString() };
const job = { Result: "success", ExecMainStatus: "0", ExecMainExitTimestamp: new Date(now - 100000).toUTCString() };

describe("backup policy and execution", () => {
  it("requires explicit manual mode, never derives mode from timer state", () => {
    expect(readMode(undefined)).toBe("automatic");
    expect(readMode("BACKUP_MODE=manual\n")).toBe("manual");
    expect(readMode("BACKUP_MODE=automatic")).toBe("automatic");
    expect(() => readMode("")).toThrow();
    expect(() => readMode("BACKUP_MODE=invalid")).toThrow();
    expect(policyOk("manual", manual)).toBe(true);
    expect(policyOk("manual", automatic)).toBe(false);
    expect(policyOk("manual", { ...manual, ActiveState: "active" })).toBe(false);
    expect(policyOk("manual", { ...manual, UnitFileState: "enabled" })).toBe(false);
    expect(policyOk("manual", { ...manual, LoadState: "not-found" })).toBe(false);
  });
  it("requires scheduled automation and a recent successful execution", () => {
    expect(policyOk("automatic", manual, job, now)).toBe(false);
    expect(policyOk("automatic", automatic, job, now)).toBe(true);
    expect(policyOk("automatic", { ...automatic, NextElapseUSecRealtime: "" }, job, now)).toBe(false);
    expect(policyOk("automatic", automatic, { ...job, Result: "exit-code" }, now)).toBe(false);
    expect(policyOk("automatic", automatic, job, now + 27 * 3600_000)).toBe(false);
  });
  it("rejects missing, non-executable or group-writable tools", () => {
    const dir = mkdtempSync(join(tmpdir(), "dx-monitor-"));
    const tool = join(dir, "restore.sh");
    try {
      expect(() => protectedPath(tool, true)).toThrow();
      writeFileSync(tool, "", { mode: 0o600 });
      expect(protectedPath(tool, true)).toBe(false);
      chmodSync(tool, 0o775);
      expect(protectedPath(tool, true)).toBe(false);
    } finally { rmSync(dir, { recursive: true }); }
  });
  it("fails closed on a missing, malformed or out-of-range port", () => {
    for (const PORT of [undefined, "", "3001/path", "65536", "0"]) expect(() => portOf({ PORT })).toThrow();
    expect(portOf({ PORT: "3001" })).toBe(3001);
  });
  it("bounds subprocesses and the whole unit and resets a failure streak", () => {
    expect(() => command("sleep", ["1"], 15)).toThrow("command-timeout");
    expect(readFileSync("scripts/health-check.sh", "utf8")).toContain("timeout --kill-after=3s 50s");
    expect(readFileSync("deploy/systemd/dx-youxiang-monitor.service", "utf8")).toContain("TimeoutStartSec=60s");
    expect(recordResult(true, 2)).toEqual({ count: 3, event: "FAILED" });
    expect(recordResult(false, 3)).toEqual({ count: 0, event: "RECOVERED" });
  });
});

describe("authenticated session probe", () => {
  const session = { capabilities: { "urn:ietf:params:jmap:core": {} }, accounts: {}, primaryAccounts: {},
    username: "fixture", state: "1", apiUrl: "/jmap/", downloadUrl: "/download/", uploadUrl: "/upload/" };
  it.each([200, 307, 401, 503, "invalid", "incomplete", "timeout"])("checks %s", async status => {
    const server = createServer((req, res) => {
      if (status === "timeout") return;
      if (status === 307) res.setHeader("Location", "/valid");
      res.statusCode = req.headers.authorization === "fixture" ? (typeof status === "number" ? status : 200) : 401;
      res.end(status === "invalid" ? "<html>" : JSON.stringify(status === "incomplete" ? {} : session));
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const url = "http://127.0.0.1:" + (server.address() as { port: number }).port;
      const probe = jsonProbe(url, { authorization: "fixture" }, status === "timeout" ? 30 : 2000);
      if (status === 200 || status === "incomplete") expect(validSession(await probe)).toBe(status === 200);
      else await expect(probe).rejects.toThrow(typeof status === "number" ? "HTTP-" + status :
        status === "timeout" ? "http-timeout" : "invalid-response");
    } finally { server.closeAllConnections(); server.close(); }
  });
});

describe("project nftables contract", () => {
  const base = { family: "inet", table: "dx_youxiang" };
  const chain = { ...base, name: "output", hook: "output", policy: "accept", type: "filter", prio: 0 };
  const uid = { match: { op: "==", left: { meta: { key: "skuid" } }, right: 999 } };
  const fresh = { match: { op: "in", left: { ct: { key: "state" } }, right: "new" } };
  const port = (right: unknown) => ({ match: { op: "==", left: { payload: { protocol: "tcp", field: "dport" } }, right } });
  const rule = (...expr: unknown[]) => ({ rule: { ...base, chain: "output", expr } });
  const allow = rule(uid, fresh, port(25), { accept: null });
  const deny = rule(fresh, port({ set: [25, 465, 587] }), { reject: { type: "tcp reset" } });
  it("accepts exact rules without comments", () => expect(firewallOk([{ chain }, allow, deny], 999)).toBe(true));
  it.each([
    ["missing", [{ chain }, allow]],
    ["order", [{ chain }, deny, allow]],
    ["wrong port", [{ chain }, rule(uid, fresh, port(26), { accept: null }), deny]],
    ["missing submission", [{ chain }, allow, rule(fresh, port(25), { reject: { type: "tcp reset" } })]],
    ["action", [{ chain }, allow, rule(fresh, port({ set: [25, 465, 587] }), { accept: null })]],
    ["direction", [{ chain: { ...chain, hook: "input" } }, allow, deny]],
    ["residual inbound gate", [{ chain }, allow, deny, { chain: { ...chain, hook: "input", name: "input" } }]],
  ])("rejects %s", (_, items) => expect(firewallOk(items, 999)).toBe(false));
  it("uses the actual UID", () => expect(firewallOk([{ chain }, allow, deny], 1001)).toBe(false));
});

describe("storage", () => {
  const fs = { bsize: 1048576, blocks: 10000, bavail: 1500, bfree: 2000, files: 1000, ffree: 500 };
  it("uses available blocks and the original inclusive percentage", () => {
    expect(storage(fs)).toMatchObject({ used: 8000, free: 1500, percent: 15, level: "WARNING" });
    expect(storage({ ...fs, bavail: 1499 }).level).toBe("CRITICAL");
    expect(storage({ ...fs, blocks: 1024, bavail: 512 }).level).toBe("CRITICAL");
  });
  it("warns and fails on inode exhaustion separately", () => {
    expect(storage({ ...fs, bavail: 2000, ffree: 150 }).level).toBe("WARNING");
    expect(storage({ ...fs, ffree: 50 }).level).toBe("CRITICAL");
  });
});
