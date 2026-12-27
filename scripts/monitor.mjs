import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, statSync, statfsSync, realpathSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { isDeepStrictEqual, parseEnv } from "node:util";

const base = "/opt/dx-youxiang/current/scripts";
const stateFile = "/run/dx-youxiang-monitor/failures";
const MiB = 1024 * 1024;

// Never log a response, environment value, command line or raw subprocess error.
class ProbeError extends Error {}
export function command(binary, args, timeout = 3000) {
  try {
    return execFileSync(binary, args, {
      encoding: "utf8", timeout, killSignal: "SIGKILL", stdio: ["ignore", "pipe", "pipe"],
      env: { PATH: "/usr/sbin:/usr/bin:/sbin:/bin", LC_ALL: "C", TZ: "UTC" }
    }).trim();
  } catch (error) {
    throw new ProbeError(error.code === "ETIMEDOUT" ? "command-timeout" : "command-error");
  }
}

export async function jsonProbe(url, headers, timeout) {
  try {
    const response = await fetch(url, { headers, redirect: "manual", signal: AbortSignal.timeout(timeout) });
    if (response.status !== 200) {
      await response.body?.cancel();
      throw new ProbeError("HTTP-" + response.status);
    }
    return await response.json();
  } catch (error) {
    if (error instanceof ProbeError) throw error;
    throw new ProbeError(error.name === "TimeoutError" ? "http-timeout" : "invalid-response");
  }
}

export function validSession(data) {
  const object = x => x !== null && typeof x === "object" && !Array.isArray(x);
  return object(data?.capabilities?.["urn:ietf:params:jmap:core"]) &&
    object(data.accounts) && object(data.primaryAccounts) &&
    ["apiUrl", "downloadUrl", "uploadUrl", "state", "username"].every(k =>
      typeof data[k] === "string" && data[k].length > 0);
}

export function portOf(config) {
  if (!/^[1-9]\d{3,4}$/.test(config.PORT) || +config.PORT < 1024 || +config.PORT > 65535)
    throw new ProbeError("invalid-port");
  return +config.PORT;
}

export function storage(s) {
  const free = s.bavail * s.bsize / MiB;
  const percent = s.blocks ? 100 * s.bavail / s.blocks : 0;
  const inode = s.files ? 100 * (s.files - s.ffree) / s.files : 100;
  const critical = free <= 512 || percent < 15 || inode >= 95;
  return { free, percent, inode, used: (s.blocks - s.bfree) * s.bsize / MiB,
    level: critical ? "CRITICAL" : percent < 20 || free < 1024 || inode >= 85 ? "WARNING" : "OK" };
}

export function readMode(input) {
  if (input === undefined) return "automatic";
  const match = /^BACKUP_MODE=(manual|automatic)$/.exec(input.trim());
  if (!match) throw new ProbeError("invalid-backup-mode");
  return match[1];
}

function mode() {
  const file = "/etc/dx-youxiang/monitor.env";
  try { return readMode(readFileSync(file, "utf8")); }
  catch (error) { if (error.code === "ENOENT") return readMode(); throw error; }
}

function properties(unit, names) {
  const result = command("systemctl", ["show", unit, ...names.map(name => "--property=" + name)]);
  return Object.fromEntries(result.split("\n").map(line => [line.split("=")[0], line.slice(line.indexOf("=") + 1)]));
}

function timer(name) {
  return properties(name + ".timer", ["LoadState", "ActiveState", "UnitFileState", "Triggers", "NextElapseUSecRealtime"]);
}

const enabled = t => t.LoadState === "loaded" && t.ActiveState === "active" && t.UnitFileState === "enabled";
export function policyOk(mode, t, job, now = Date.now()) {
  if (t.LoadState !== "loaded" || t.Triggers !== "dx-youxiang-backup.service") return false;
  if (mode === "manual") return t.UnitFileState === "disabled" && t.ActiveState === "inactive";
  const next = Date.parse(t.NextElapseUSecRealtime);
  const last = Date.parse(job?.ExecMainExitTimestamp);
  const dayWithJitter = 26 * 3600_000;
  return mode === "automatic" && enabled(t) && next > now && next - now <= dayWithJitter &&
    job?.Result === "success" && job.ExecMainStatus === "0" && last <= now && now - last <= dayWithJitter;
}

export function protectedPath(path, executable = false) {
  let p = realpathSync(path);
  const file = statSync(p);
  if (!file.isFile() || (executable && !(file.mode & 0o100))) return false;
  for (;;) {
    const s = statSync(p);
    if (s.uid !== 0 || (s.mode & 0o022)) return false;
    if (p === "/") return true;
    p = dirname(p);
  }
}

// Match the complete ordered contract of firewall.sh, ignoring handles and comments.
export function firewallOk(items, uid) {
  const table = "dx_youxiang";
  const chains = items.flatMap(item => item.chain ?? []);
  const rules = items.flatMap(item => item.rule ?? []);
  const output = chains[0];
  const sameTable = x => x.family === "inet" && x.table === table;
  if (!Number.isInteger(uid) || uid <= 0 || chains.length !== 1 || !sameTable(output) ||
      output.name !== "output" || output.hook !== "output" || output.type !== "filter" ||
      output.prio !== 0 || output.policy !== "accept" || rules.length !== 2 ||
      !rules.every(r => sameTable(r) && r.chain === "output")) return false;
  const match = (left, right, op = "==") => ({ match: { op, left, right } });
  const user = match({ meta: { key: "skuid" } }, uid);
  const fresh = match({ ct: { key: "state" } }, "new", "in");
  const port = { payload: { protocol: "tcp", field: "dport" } };
  return isDeepStrictEqual(rules[0].expr, [user, fresh, match(port, 25), { accept: null }]) &&
    isDeepStrictEqual(rules[1].expr, [fresh, match(port, { set: [25, 465, 587] }), { reject: { type: "tcp reset" } }]);
}

function disk(label, path) {
  const { free, used, percent, inode, level } = storage(statfsSync(path));
  console.log(label + "_USED_MIB=" + Math.round(used), label + "_FREE_MIB=" + Math.floor(free),
    label + "_FREE_PERCENT=" + percent.toFixed(2), label + "_INODE_PERCENT=" + inode.toFixed(2), level);
  return level !== "CRITICAL";
}

export function recordResult(failed, previous) {
  const count = failed ? previous + 1 : 0;
  return { count, event: failed ? "FAILED" : previous ? "RECOVERED" : "OK" };
}

async function main() {
  let failed = false;
  async function check(name, probe) {
    try {
      const result = await probe();
      if (!result) throw new ProbeError("condition");
      console.log(name, result === true ? "PASS" : "PASS(" + result + ")");
    } catch (error) {
      failed = true;
      console.log(name, "FAIL", error instanceof ProbeError ? error.message : "unavailable");
    }
  }

  const app = parseEnv(readFileSync("/etc/dx-youxiang/app.env", "utf8"));
  const local = () => "http://127.0.0.1:" + portOf(app);
  await check("script-permissions", () => protectedPath(base + "/health-check.sh", true) &&
    protectedPath(base + "/monitor.mjs") && protectedPath(process.execPath, true));
  await check("web-health", async () => (await jsonProbe(local() + "/healthz", {}, 5000)).status === "ok");
  await check("web-readiness", async () => {
    const data = await jsonProbe(local() + "/readyz", {}, 14000);
    return data.status === "ready" && ["web", "database", "jmap", "stalwart", "mailStorage", "tls"]
      .every(k => data.checks?.[k]?.ok === true);
  });
  await check("stalwart-jmap", async () => {
    if (!app.STALWART_USERNAME || !app.STALWART_PASSWORD) return false;
    const authorization = "Basic " + Buffer.from(app.STALWART_USERNAME + ":" + app.STALWART_PASSWORD).toString("base64");
    return validSession(await jsonProbe("http://127.0.0.1:8080/jmap/session", { authorization }, 5000));
  });
  const mail = app.MAIL_STORAGE_PATH;
  await check("mail-storage", () => disk("MAIL_STORAGE", mail));
  await check("app-storage", () => {
    const dir = dirname(app.DATABASE_PATH);
    if (statSync(dir).dev === statSync(mail).dev) return "shared-with-mail";
    return disk("APP_STORAGE", dir);
  });

  for (const [port, name] of [[25, "smtp-listener"], [587, "submission-587"], [465, "submissions-465"], [993, "imaps-listener"]]) {
    await check(name, () => /^(0\.0\.0\.0|\*|\[::\]):/m.test(command("ss", ["-Hlnpt", "sport = :" + port])
      .split("\n").filter(line => line.includes('"stalwart"')).map(line => line.trim().split(/\s+/)[3]).join("\n")));
  }
  let nft;
  await check("firewall-policy", () => {
    const uid = Number(command("id", ["-u", "stalwart"]));
    const pid = Number(properties("stalwart.service", ["MainPID"]).MainPID);
    if (!pid || statSync("/proc/" + pid).uid !== uid) return false;
    nft = JSON.parse(command("nft", ["-j", "list", "table", "inet", "dx_youxiang"])).nftables;
    return firewallOk(nft, uid);
  });
  await check("smtp-inbound-ready", () => existsSync("/var/lib/dx-youxiang/smtp-inbound.enabled") &&
    nft?.some(i => i.table?.name === "dx_youxiang") && !nft.some(i => i.chain?.hook === "input"));
  await check("backup-policy", () => {
    const selected = mode();
    const job = selected === "automatic" ? properties("dx-youxiang-backup.service",
      ["Result", "ExecMainStatus", "ExecMainExitTimestamp"]) : undefined;
    return policyOk(selected, timer("dx-youxiang-backup"), job) && selected;
  });
  await check("backup-tools", () => ["backup.sh", "restore.sh"].every(name => protectedPath(base + "/" + name, true)));
  await check("monitor-timer", () => enabled(timer("dx-youxiang-monitor")));
  await check("certbot-timer", () => enabled(timer("certbot")));

  // Direct installer checks do not consume or overwrite the scheduled run history.
  if (process.env.RUNTIME_DIRECTORY === dirname(stateFile)) {
    const previous = existsSync(stateFile) ? Number(readFileSync(stateFile, "utf8")) : 0;
    const { count, event } = recordResult(failed, previous);
    writeFileSync(stateFile, String(count), { mode: 0o600 });
    console.log("monitor", event, "consecutive_failures=" + count);
  }
  process.exitCode = failed ? 1 : 0;
}

if (import.meta.main) {
  main().catch(() => {
    console.error("monitor FAIL configuration-or-runtime");
    process.exitCode = 1;
  });
}
