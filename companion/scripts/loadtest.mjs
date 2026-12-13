#!/usr/bin/env node
/**
 * Safe, controlled multi-bot load test against a running Minecraft server.
 * Connects lightweight Mineflayer bots in staggered steps, measures:
 * - max simultaneous bots accepted (including vanilla LAN 8-player cap detection)
 * - average join latency (ms)
 * - Node RSS memory (MB) per bot
 * - Java server CPU & RSS memory
 * Always cleanly disconnects ALL test bots on finish or SIGINT!
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import mineflayer from "mineflayer";
import pathfinderPkg from "mineflayer-pathfinder";

const { pathfinder, Movements } = pathfinderPkg;

const HOME = process.env.HERMES_HOME || path.join(process.env.HOME, ".hermes/profiles/minobotto");
const CONFIG = path.join(HOME, "minecraft", "server.json");

let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(CONFIG, "utf8")); } catch { /* defaults */ }

const HOST = process.argv[2] || cfg.host || "127.0.0.1";
const PORT = Number(process.argv[3] || cfg.port || 12345);
const MAX_TRY = Number(process.argv[4] || 16);
const VERSION = cfg.version || "1.21.11";

const bots = [];
const results = [];

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function javaStats() {
  try {
    const out = execSync("ps -C java -o %cpu=,rss= --no-headers | head -n 1", { encoding: "utf8" }).trim();
    const [cpu, rssKb] = out.split(/\s+/).map(Number);
    return { cpuPct: cpu || 0, rssMb: Math.round((rssKb || 0) / 1024) };
  } catch {
    return { cpuPct: 0, rssMb: 0 };
  }
}

function nodeRssMb() {
  return Math.round(process.memoryUsage().rss / (1024 * 1024));
}

function connectBot(name) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };

    const bot = mineflayer.createBot({
      host: HOST,
      port: PORT,
      username: name,
      version: VERSION,
      auth: "offline",
      hideErrors: true,
      checkTimeoutInterval: 30_000,
    });
    bot.loadPlugin(pathfinder);

    const timer = setTimeout(() => {
      try { bot.quit(); } catch { /* ignore */ }
      finish({ ok: false, name, reason: "timeout (12s)" });
    }, 12_000);

    bot.once("spawn", () => {
      const m = new Movements(bot);
      m.canOpenDoors = true;
      bot.pathfinder.setMovements(m);
      const joinMs = Date.now() - t0;
      bots.push(bot);
      finish({ ok: true, name, joinMs, onlineTotal: Object.keys(bot.players).length });
    });

    bot.once("kicked", (reason) => {
      finish({ ok: false, name, reason: "kicked: " + String(reason).slice(0, 180) });
    });

    bot.once("error", (err) => {
      finish({ ok: false, name, reason: "error: " + String(err.message || err).slice(0, 120) });
    });
  });
}

function cleanup() {
  for (const b of bots) {
    try { b.quit(); } catch { /* ignore */ }
  }
  bots.length = 0;
}

process.on("SIGINT", () => { cleanup(); process.exit(0); });

console.log(`=== MINOBOTTO SERVER LOAD TEST ===`);
console.log(`Target: ${HOST}:${PORT} (MC ${VERSION}), trying up to ${MAX_TRY} bots...`);
const baseNodeMb = nodeRssMb();
const baseJava = javaStats();
console.log(`Baseline: Node=${baseNodeMb} MB, Java CPU=${baseJava.cpuPct}%, Java RAM=${baseJava.rssMb} MB`);

let stopReason = "reached_max_try";
for (let i = 1; i <= MAX_TRY; i++) {
  const name = i === 1 ? "MinoBotto" : `MinoTest${i - 1}`;
  const res = await connectBot(name);
  const nMb = nodeRssMb();
  const jStats = javaStats();

  if (!res.ok) {
    stopReason = res.reason;
    console.log(`Bot #${i} (${name}): FAILED -> ${res.reason}`);
    break;
  }

  results.push({ ...res, nodeMb: nMb, javaCpu: jStats.cpuPct, javaMb: jStats.rssMb });
  console.log(
    `Bot #${i} (${name}): OK in ${res.joinMs}ms | online=${res.onlineTotal} | Node=${nMb}MB (+${Math.round((nMb - baseNodeMb) / i)}MB/bot) | Java CPU=${jStats.cpuPct}% RAM=${jStats.rssMb}MB`
  );
  await sleep(700);
}

// Hold steady for 3 seconds to verify stability (no disconnects / timeouts)
await sleep(3000);
const aliveAfterHold = bots.filter((b) => b._client && !b._client.ended).length;
const peakNodeMb = nodeRssMb();
const peakJava = javaStats();

console.log(`\n=== SUMMARY ===`);
console.log(JSON.stringify({
  host: HOST,
  port: PORT,
  version: VERSION,
  botsJoined: results.length,
  aliveAfter3sHold: aliveAfterHold,
  stopReason,
  avgJoinMs: results.length ? Math.round(results.reduce((s, r) => s + r.joinMs, 0) / results.length) : 0,
  nodeBaseMb: baseNodeMb,
  nodePeakMb: peakNodeMb,
  estMbPerBot: results.length ? Math.round((peakNodeMb - baseNodeMb) / results.length) : 0,
  javaBase: baseJava,
  javaPeak: peakJava,
}, null, 2));

cleanup();
await sleep(500);
process.exit(0);
