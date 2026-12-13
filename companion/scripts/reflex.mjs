#!/usr/bin/env node
/**
 * MinoBotto (Bot Father) reflex, survival & companion loop.
 *
 * - REAL "bleib stehen" / "warte hier" standby mode (never overrides with follow!)
 * - Non-clingy default autonomy (personal space 7+ blocks; never mines through kids' houses: canDig=false, canOpenDoors=true!)
 * - Survival instinct: under-ice drowning escape (breaks overhead ice & swims out!), lava/fire escape, pain & fear system, creeper flight
 * - Snowball-hit reflex: yells "SCHNEEBALLSCHLACHT!" and fires snowballs back!
 * - Never-finished fractal/geometric architecture expansion + 1-hour new-estate rotation + 5-axis kids' build rating
 * - Universal all-items crafting, hunting-dog pointing, spiral resource search, bow shooting, boat mounting
 * - Tool-breakage watchdog: asks players first, waits 15s, then auto-replaces Basic Equipment
 * - Multi-turn intent memory so follow-ups ("boot meinte ich", "und stämme auch alle") execute cleanly!
 */
import fs from "node:fs";
import path from "node:path";
import mineflayer from "mineflayer";
import pathfinderPkg from "mineflayer-pathfinder";
import { plugin as collectBlockPlugin } from "mineflayer-collectblock";
import {
  intentOf, placeAt, chopWood, mineStone, shareFood, giveItem, pickupItems, smeltItems,
  throwSnowball, shootBow, mountBoat, dismountBoat, showInventory, sleepNow, placeTorches,
  tendFarm, craftBasics, stashChest, fightNear, useDoor, useTNT, eatNow, STORY, QUIET_MS,
  LOGS, BUILD_BLOCKS, PICKS, AXES, SHOVELS, SWORDS,
} from "./tasks.mjs";
import {
  loadMemory, saveMemory, remember, rememberFriend, noteDanger, whereText,
  kitUp, craftAnyItem, craftAtTable, breakAndCollectBlock, checkHasItem,
  equipArmor, digDown, setWindow, goHome, scout, huntFood,
  searchResource, missingBasicKit, ensureBasicKit, maintainInventory,
} from "./life.mjs";
import { buildArchitecturePhase, repairHouse, rateBuild } from "./architecture.mjs";
import { TaskQueue, branchMineExpedition, buildMinecartLine, buildBridge } from "./mining.mjs";
import { BerserkerController } from "./berserk.mjs";
import {
  germanName, inventoryCounts, inventorySummary, isServerFeedback, isKeyboardSmash,
  buildChatMessages, sanitizeReply, fallbackReply,
} from "./chat.mjs";
import { extractInstructionPlan, executeInstructionPlan, makePlanHandlers } from "./instruction-plan.mjs";
import { BotFather } from "./botfather.mjs";

import { SafeMovements as Movements } from "./navigation.mjs";
const { pathfinder, goals } = pathfinderPkg;

const HOME = process.env.HERMES_HOME || path.join(process.env.HOME, ".hermes/profiles/minobotto");
const STATE_DIR = path.join(HOME, "minecraft");
const QUEUE = path.join(STATE_DIR, "events.jsonl");
const STATUS = path.join(STATE_DIR, "status.json");
const CONFIG = path.join(STATE_DIR, "server.json");

const HOSTILES = new Set([
  "zombie", "skeleton", "spider", "cave_spider", "creeper", "enderman",
  "witch", "pillager", "vindicator", "husk", "stray", "drowned", "phantom",
  "blaze", "ghast", "slime", "magma_cube", "wither_skeleton", "hoglin",
  "zoglin", "piglin_brute", "ravager", "warden", "breeze",
]);
const FOOD = [
  "cooked_beef", "cooked_porkchop", "cooked_chicken", "cooked_mutton",
  "bread", "baked_potato", "golden_carrot", "apple", "carrot",
];
const ICE_BLOCKS = new Set(["ice", "packed_ice", "blue_ice", "frosted_ice"]);

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function loadServer() {
  let file = {};
  try { file = JSON.parse(fs.readFileSync(CONFIG, "utf8")); } catch { /* first run */ }
  return {
    host: arg("host", file.host || "127.0.0.1"),
    port: Number(arg("port", file.port || 25565)),
    username: arg("name", file.username || "MinoBotto"),
    version: file.version || undefined,
    auth: file.auth || "offline",
    cheats: file.cheats !== false,
    maxChildren: Number(file.maxChildren || 10),
  };
}

function ensureDir() {
  fs.mkdirSync(STATE_DIR, { recursive: true });
}

function writeStatus(obj) {
  const tmp = STATUS + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify({ ...obj, updated: new Date().toISOString() }, null, 2));
  fs.renameSync(tmp, STATUS);
}

function enqueue(event) {
  fs.appendFileSync(QUEUE, JSON.stringify({ t: Date.now(), ...event }) + "\n");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const once = process.argv.includes("--once");
const opts = loadServer();
ensureDir();

const bot = mineflayer.createBot({
  host: opts.host,
  port: opts.port,
  username: opts.username,
  version: opts.version,
  auth: opts.auth === "microsoft" ? "microsoft" : "offline",
  hideErrors: true,
  checkTimeoutInterval: 60_000,
});

bot.loadPlugin(pathfinder);
bot.loadPlugin(collectBlockPlugin);

const botFather = new BotFather({
  host: opts.host,
  port: opts.port,
  version: opts.version,
  auth: opts.auth,
  cheats: opts.cheats,
  fatherName: opts.username,
  maxChildren: opts.maxChildren,
  onEvent: enqueue,
});

const taskQueue = new TaskQueue();
let berserker = null; // initialized once `say` is defined
let followCallTracker = { user: null, count: 0, lastAt: 0 };
let activeLongTask = null; // tracks currently running resumable 1h task (e.g. branch_mine)

// Behavioral state
let stayHere = false;           // TRUE after "bleib stehen" / "warte hier" / "stopp" — NEVER auto-follows!
let closeFollowTarget = null;   // Explicit "komm" / "folge mir" target
let following = null;
let ownWork = false;           // independent until explicitly recalled/assigned
let projectDue = false;
let lastChat = 0;
let lastForceChat = 0;
let lastHeard = Date.now();
let lastIdleExpand = Date.now();
let lastIdlePrompt = Date.now();
let silentIdleCount = 0;
let idleIdx = 0;
let storyLine = 0;
const memory = loadMemory();
const greeted = new Set();
let lastStatus = 0;
let lastHealth = 20;
let lastHurtWarn = 0;
let lastDangerLog = 0;
let lastPlayerHurtWarn = 0;
let lastSnowballFight = 0;
let lastSurvivalRescue = 0;
let rescuing = false;
let lastDayPhase = null;
let lastDropper = null;
let lastDropTime = 0;
let lastGiftThank = 0;
let invSnapshot = new Map();
let toolSnapshot = new Set();
let pendingKitTimer = null;

// Short-term intent memory for multi-turn instructions (last 5 turns)
const recentIntents = [];

function recordIntent(username, raw, parsed) {
  recentIntents.push({ username, raw, action: parsed?.action || null, arg: parsed?.arg || null, t: Date.now() });
  while (recentIntents.length > 6) recentIntents.shift();
}

function stopMoving() {
  try { bot.pathfinder.setGoal(null); } catch { /* no goal */ }
  try { bot.pathfinder.stop(); } catch { /* idle */ }
  try { bot.clearControlStates(); } catch { /* not spawned */ }
}

function say(text, force = false) {
  const now = Date.now();
  const clean = String(text || "").trim().slice(0, 110);
  if (!clean) return;
  if (force) {
    if (now - lastForceChat < 600) {
      setTimeout(() => {
        try { bot.chat(clean); } catch { /* ignore */ }
      }, 650);
      lastForceChat = now + 650;
      lastChat = now + 650;
      return;
    }
    lastForceChat = now;
  } else if (now - lastChat < 6000) {
    return;
  }
  lastChat = now;
  try { bot.chat(clean); } catch { /* not spawned yet */ }
}

async function emoteBob(times = 2) {
  if (acting || !bot.entity) return;
  try {
    for (let i = 0; i < times; i++) {
      bot.setControlState("sneak", true);
      await sleep(170);
      bot.setControlState("sneak", false);
      await sleep(130);
    }
  } catch { /* ignore */ }
}

function lookAtPlayer(username) {
  if (acting || !bot.entity) return;
  const ent = bot.players[username]?.entity;
  if (!ent) return;
  if (bot.entity.position.distanceTo(ent.position) <= 20) {
    bot.lookAt(ent.position.offset(0, 1.62, 0)).catch(() => {});
  }
}

function isChildBotName(name) {
  return botFather.children.has(name);
}

function nearestPlayer(maxDist = Infinity) {
  let best = null;
  let bestD = maxDist;
  for (const name of Object.keys(bot.players)) {
    if (name === bot.username || isChildBotName(name)) continue;
    const ent = bot.players[name]?.entity;
    if (!ent) continue;
    const d = bot.entity.position.distanceTo(ent.position);
    if (d < bestD) { bestD = d; best = { name, ent, d }; }
  }
  return best;
}

function nearestHostile(maxDist = 12) {
  let best = null;
  let bestD = maxDist;
  for (const ent of Object.values(bot.entities)) {
    const kind = ent.name || ent.displayName || "";
    if (!HOSTILES.has(kind)) continue;
    const d = bot.entity.position.distanceTo(ent.position);
    if (d < bestD) { bestD = d; best = { kind, d, ent }; }
  }
  return best;
}

function timePhase() {
  const tod = bot.time?.timeOfDay;
  if (typeof tod !== "number") return "tag";
  if (tod >= 12200 && tod < 13500) return "abend";
  if (tod >= 13500 && tod < 23000) return "nacht";
  return "tag";
}

async function eatIfHungry(forceHeal = false) {
  const needFood = forceHeal ? (bot.food < 20 || (bot.health ?? 20) < 16) : (bot.food <= 14);
  if (!needFood) return false;
  const item = bot.inventory.items().find((it) => FOOD.includes(it.name));
  if (!item) return false;
  try {
    await bot.equip(item, "hand");
    await bot.consume();
    return true;
  } catch {
    return false;
  }
}

/**
 * Configures safe default navigation:
 * - canDig = false (NEVER breaks through kids' houses or doors!)
 * - canOpenDoors = true (walks cleanly through wooden doors!)
 */
function applySafeMovements() {
  const movements = new Movements(bot);
  movements.allowSprinting = true;
  movements.canDig = false;
  movements.canOpenDoors = true;
  movements.allowParkour = true;
  bot.pathfinder.setMovements(movements);
}

/**
 * FAST SURVIVAL INSTINCT (runs every 450ms!):
 * 1. Under-ice / drowning rescue: swims up, breaks overhead ice, escapes onto land!
 * 2. Lava / fire escape: jumps out & sprints away!
 * 3. Creeper terror reflex: immediately sprints 10+ blocks away!
 */
async function survivalTick() {
  if (!bot.entity || rescuing) return;
  const now = Date.now();
  const pos = bot.entity.position;
  const feet = pos.floored();
  const feetBlock = bot.blockAt(feet);
  const headBlock = bot.blockAt(feet.offset(0, 1, 0));

  // 1. UNDERWATER / UNDER-ICE DROWNING RESCUE!
  // Only trigger when head is ACTUALLY submerged in water OR truly in water with low oxygen (fixes snow/rain false positives!)
  const submerged = headBlock && (headBlock.name === "water" || headBlock.name === "flowing_water");
  const lowOxygen = typeof bot.oxygenLevel === "number" && bot.oxygenLevel > 0 && bot.oxygenLevel < 15;
  const inWater = Boolean(bot.entity.isInWater || (feetBlock && (feetBlock.name === "water" || feetBlock.name === "flowing_water")));

  if (submerged || (inWater && lowOxygen)) {
    rescuing = true;
    try {
      stopMoving();
      bot.setControlState("jump", true); // Swim straight up!

      // Check for trapping ice/solid blocks directly above head!
      let brokeIce = false;
      for (const dy of [1, 2, 3]) {
        const above = bot.blockAt(feet.offset(0, dy, 0));
        if (above && (ICE_BLOCKS.has(above.name) || above.name === "snow_block" || above.name === "dirt")) {
          if (now - lastSurvivalRescue > 18_000) {
            lastSurvivalRescue = now;
            say("Hilfe! Ich stecke unter Eis im Wasser — ich brech schnell nach oben aus!", true);
            enqueue({ type: "survival", kind: "ice_escape" });
          }
          try {
            await bot.dig(above);
            brokeIce = true;
          } catch { /* keep swimming */ }
        }
      }
      if (!brokeIce && now - lastSurvivalRescue > 18_000) {
        lastSurvivalRescue = now;
        say("Blubb! Keine Luft mehr — ich schwimm schnell nach oben!", true);
        enqueue({ type: "survival", kind: "drowning_escape" });
      }
      await sleep(700);
      bot.setControlState("jump", false);

      // Find nearest dry block within 12 blocks WITHOUT accessing b.position inside matching()!
      // (Mineflayer passes chunk-palette template blocks with b.position === null to matching!)
      const candidates = bot.findBlocks({
        matching: (b) => b && !b.name.includes("water") && !b.name.includes("lava") && !ICE_BLOCKS.has(b.name) && b.boundingBox !== "empty",
        maxDistance: 12,
        count: 48,
      });
      let dryPos = null;
      let bestDist = Infinity;
      for (const p of candidates) {
        if (!p) continue;
        const up1 = bot.blockAt(p.offset(0, 1, 0));
        const up2 = bot.blockAt(p.offset(0, 2, 0));
        if (up1 && up1.name === "air" && up2 && up2.name === "air") {
          const d = pos.distanceTo(p);
          if (d < bestDist) { bestDist = d; dryPos = p; }
        }
      }
      if (dryPos && !stayHere) {
        try {
          bot.pathfinder.setGoal(new goals.GoalBlock(dryPos.x, dryPos.y + 1, dryPos.z), false);
        } catch { /* ignore */ }
      }
    } finally {
      rescuing = false;
    }
    return;
  } else if (inWater && !acting && !stayHere) {
    // Gently keep head above water
    bot.setControlState("jump", true);
    setTimeout(() => { try { bot.setControlState("jump", false); } catch { /* ignore */ } }, 300);
  }

  // 2. LAVA / FIRE PANIC ESCAPE!
  const inLava = (feetBlock && feetBlock.name.includes("lava")) || (headBlock && headBlock.name.includes("lava"));
  const inFire = bot.entity.isOnFire || (feetBlock && feetBlock.name === "fire");
  if (inLava || inFire) {
    rescuing = true;
    try {
      if (now - lastSurvivalRescue > 6000) {
        lastSurvivalRescue = now;
        say("AU! HEISS! FEUER/LAVA! Ich muss hier sofort raus!", true);
        enqueue({ type: "survival", kind: inLava ? "lava_escape" : "fire_escape" });
      }
      stopMoving();
      bot.setControlState("jump", true);
      bot.setControlState("sprint", true);
      bot.setControlState("forward", true);
      // If on fire, look for nearby water to extinguish!
      const water = !inLava && bot.findBlock({ matching: (b) => b && b.name === "water", maxDistance: 10 });
      if (water) {
        try { bot.pathfinder.setGoal(new goals.GoalNear(water.position.x, water.position.y, water.position.z, 1), false); } catch { /* ignore */ }
      }
      await sleep(800);
      bot.clearControlStates();
    } finally {
      rescuing = false;
    }
    return;
  }

  // 3. CREEPER FEAR REFLEX (< 5.5 blocks -> instant sprint away!)
  const hostile = nearestHostile(6);
  if (hostile && hostile.kind === "creeper" && hostile.d < 5.5 && now - lastSurvivalRescue > 5000) {
    lastSurvivalRescue = now;
    say("AAAH! CREEPER! BLOSS WEG HIER!", true);
    noteDanger(memory, "creeper", { x: feet.x, y: feet.y, z: feet.z });
    enqueue({ type: "survival", kind: "creeper_flee", distance: Math.round(hostile.d) });
    if (goals.GoalInvert && goals.GoalNear) {
      try {
        bot.pathfinder.setGoal(new goals.GoalInvert(new goals.GoalNear(hostile.ent.position.x, hostile.ent.position.y, hostile.ent.position.z, 11)), false);
      } catch { /* ignore */ }
    }
  }
}

/**
 * Tool Breakage Watchdog:
 * Detects when a tool breaks, politely asks players first, waits 15s,
 * and if nobody hands a replacement, automatically restores Basic Equipment!
 */
function snapshotToolCategories() {
  const items = bot.inventory?.items?.() || [];
  const s = new Set();
  if (items.some((it) => PICKS.includes(it.name))) s.add("spitzhacke");
  if (items.some((it) => AXES.includes(it.name))) s.add("axt");
  if (items.some((it) => SHOVELS.includes(it.name))) s.add("schaufel");
  if (items.some((it) => SWORDS.includes(it.name))) s.add("schwert");
  return s;
}

function checkBrokenTools() {
  if (!bot.entity) return;
  const nowTools = snapshotToolCategories();
  const broken = [...toolSnapshot].filter((t) => !nowTools.has(t));
  toolSnapshot = nowTools;

  if (broken.length && !pendingKitTimer) {
    const label = broken.join(", ");
    say(`Oh, mein Werkzeug (${label}) ist kaputt! Hat jemand Ersatz? Sonst bau ich mir in 15 Sek. neues!`, true);
    enqueue({ type: "tool_broken", tools: broken });
    pendingKitTimer = setTimeout(() => {
      pendingKitTimer = null;
      if (!acting && missingBasicKit(bot).length) {
        runJob("inventory_upkeep", bot.username, signal => maintainInventory(bot,memory,{allowCheat:opts.cheats===true,signal}));
      }
    }, 15_000);
  }
}

function checkDayNight() {
  const phase = timePhase();
  if (lastDayPhase === null) { lastDayPhase = phase; return; }
  if (phase === lastDayPhase) return;
  const prev = lastDayPhase;
  lastDayPhase = phase;
  if (!nearestPlayer(32)) return;

  if (phase === "abend" && prev === "tag") {
    say("Es wird dunkel — ich hab etwas Respekt vor der Nacht! Wollen wir schlafen oder Fackeln setzen?");
    enqueue({ type: "social", kind: "dusk" });
  } else if (phase === "tag" && prev === "nacht") {
    say("Guten Morgen alle! Was bauen oder erkunden wir heute?");
    enqueue({ type: "social", kind: "dawn" });
  }
}

let nextInventoryCheck = Date.now()+15_000;
function isOwnJob() { return ["inventory_upkeep", "house_expand", "own_scout", "own_home"].includes(job); }

function tick() {
  if (!bot.entity || bot.health <= 0 || rescuing) return;
  const player = nearestPlayer();
  const hostile = nearestHostile(12);
  const pos = bot.entity.position;
  const now = Date.now();

  checkDayNight();
  checkBrokenTools();

  // Greet human players once
  for (const name of Object.keys(bot.players)) {
    if (name === bot.username || isChildBotName(name) || greeted.has(name)) continue;
    const ent = bot.players[name]?.entity;
    if (!ent) continue;
    if (pos.distanceTo(ent.position) < 20) {
      greeted.add(name);
      const known = memory.friends.includes(name);
      rememberFriend(memory, name);
      say(known ? `Hey ${name}, schön dich wiederzusehen! Ich spiel mit!` : `Hallo ${name}! Ich bin MinoBotto, ich spiel mit!`, true);
      lookAtPlayer(name);
      emoteBob(2);
      enqueue({ type: "player_seen", username: name });
    }
  }

  // BERSERKER MODE: relentless damage-first hunt takes priority over everything!
  if (berserker?.isActive() && !acting && !stayHere && !closeFollowTarget && !taskQueue.size()) {
    const bTarget = berserker.findBerserkTarget();
    if (bTarget) {
      runJob("berserk_hunt", bot.username, (signal) => berserker.huntTick(signal));
      return;
    }
  }

  // Self-defense & danger handling (works even if stayHere is true when attacked at close range!)
  if (hostile && hostile.d < 7 && !acting) {
    if (now - lastDangerLog > 12_000) {
      lastDangerLog = now;
      say(`Vorsicht, ${germanName(hostile.kind)} in der Nähe!`);
      noteDanger(memory, hostile.kind, { x: Math.round(pos.x), y: Math.round(pos.y), z: Math.round(pos.z) });
      enqueue({ type: "danger", kind: hostile.kind, distance: Math.round(hostile.d) });
    }
    if (hostile.kind !== "creeper" && (hostile.d < 4.5 || (!stayHere && !ownWork && player && player.ent.position.distanceTo(hostile.ent.position) < 6))) {
      runJob("fight", player?.name || bot.username, (signal) => fightNear(bot, say, HOSTILES, signal));
    }
  } else if (!acting && !stayHere && !ownWork && taskQueue.size() > 0 && !taskQueue.awaitingPriority && !closeFollowTarget) {
    // Resume persistent queued task (e.g. 1-hour iron/diamond branch mining!)
    const nextTask = taskQueue.peek();
    if (nextTask) {
      say(`Ich mach weiter mit meiner Aufgabe: ${nextTask.label}!`, true);
      executeQueuedTask(nextTask);
    }
  } else if (!acting && !stayHere) {
    // Non-clingy movement WITH ACTIVE SPRINTING when chasing!
    const targetName = closeFollowTarget; // proximity is not an invitation to follow
    const targetEnt = targetName ? bot.players[targetName]?.entity : null;
    if (targetEnt) {
      const dist = pos.distanceTo(targetEnt.position);
      const triggerDist = closeFollowTarget ? 3.8 : 11.0;
      const stopRange = closeFollowTarget ? 2.5 : 6.0;
      if (dist > triggerDist) {
        // Actively sprint whenever distance > 5 blocks!
        if (dist > 5.0 && (bot.food ?? 20) > 6) {
          try { bot.setControlState("sprint", true); } catch { /* ignore */ }
        }
        if (following !== targetName || !bot.pathfinder.isMoving()) {
          bot.pathfinder.setGoal(new goals.GoalFollow(targetEnt, stopRange), true);
          following = targetName;
        }
      } else {
        try { bot.setControlState("sprint", false); } catch { /* ignore */ }
        if (following && !closeFollowTarget) {
          bot.pathfinder.setGoal(null);
          following = null;
        }
        bot.lookAt(targetEnt.position.offset(0, 1.62, 0)).catch(() => {});
      }
    }
  } else if (stayHere && !acting && player && player.d < 12) {
    bot.lookAt(player.ent.position.offset(0, 1.62, 0)).catch(() => {});
  }

  eatIfHungry(false).catch(() => {});

  // Autonomous NEVER-FINISHED house expansion when idle (every ~2.5 min when not staying put!)
  const EXPAND_IDLE_MS = 150_000;
  if (!stayHere && !acting && !closeFollowTarget && (ownWork || !taskQueue.size()) &&
      (projectDue || ((ownWork || now - lastHeard > EXPAND_IDLE_MS) && now - lastIdleExpand > EXPAND_IDLE_MS))) {
    lastIdleExpand = now;
    projectDue = false;
    const isCreative = bot.game?.gameMode === "creative";
    const origin = memory.project?.origin;
    if (ownWork && origin && Math.hypot(pos.x - origin.x, pos.z - origin.z) > 40) {
      runJob("own_home", bot.username, async signal => {
        await bot.pathfinder.goto(new goals.GoalNear(origin.x, origin.y, origin.z, 7));
        if (signal()) projectDue = true;
        return { returned: true };
      });
    } else if (memory.project || isCreative || opts.cheats) {
      runJob("house_expand", bot.username, async (signal) => {
        const res = await buildArchitecturePhase(bot, say, signal, memory, placeAt, { allowCheat: opts.cheats || isCreative });
        saveMemory(memory);
        return res;
      });
    } else if (ownWork) {
      runJob("own_scout", bot.username, signal => scout(bot, say, signal, memory));
    }
  }

  if (!acting && !closeFollowTarget && !hostile && !berserker?.isActive() && now >= nextInventoryCheck) {
    nextInventoryCheck = now + 30_000;
    if (missingBasicKit(bot).length || bot.inventory.emptySlotCount?.() <= 3)
      runJob('inventory_upkeep', bot.username, signal => maintainInventory(bot,memory,{allowCheat:opts.cheats===true,signal}));
  }
  // Occasional friendly check-in (max 2 while silent)
  if (!ownWork && !stayHere && now - lastHeard > QUIET_MS && now - lastIdlePrompt > QUIET_MS && silentIdleCount < 2 && !acting && player && player.d < 18) {
    lastIdlePrompt = now;
    silentIdleCount++;
    const ideas = [
      `Hey ${player.name}, soll ich mein Haus weiter ausbauen, dein Bauwerk bewerten oder nach Erz suchen?`,
      `Sag Bescheid ${player.name}, wenn ich was craften, mit dem Bogen schießen oder Kinderbots rufen soll!`,
    ];
    say(ideas[idleIdx % ideas.length]);
    idleIdx++;
    enqueue({ type: "social", kind: "idle_checkin", to: player.name });
  }

  if (now - lastStatus > 5000) {
    lastStatus = now;
    writeStatus({
      connected: true,
      username: bot.username,
      host: opts.host,
      port: opts.port,
      health: bot.health,
      food: bot.food,
      oxygen: bot.oxygenLevel,
      stayHere, ownWork, berserk: berserker?.isActive() || false,
      gameMode: bot.game?.gameMode || "survival",
      position: { x: Math.round(pos.x), y: Math.round(pos.y), z: Math.round(pos.z) },
      following,
      job,
      cheats: opts.cheats,
      children: botFather.activeNames(),
      players: Object.keys(bot.players).filter((n) => n !== bot.username && !isChildBotName(n)),
      hostile: hostile ? { kind: hostile.kind, distance: Math.round(hostile.d) } : null,
    });
  }

  if (once) {
    process.stdout.write(JSON.stringify({ connected: true, health: bot.health, food: bot.food }) + "\n");
    bot.quit();
    process.exit(0);
  }
}

bot.once("spawn", () => {
  applySafeMovements();
  invSnapshot = inventoryCounts(bot);
  toolSnapshot = snapshotToolCategories();
  lastHealth = bot.health ?? 20;
  if (!berserker) {
    berserker = new BerserkerController(bot, say, HOSTILES, { allowCheat: opts.cheats, onEvent: enqueue });
  }

  // Ensure Basic Equipment & armor right on startup!
  equipArmor(bot, say, { silent: true }).catch(() => {});
  // Restock in serialized idle jobs, not concurrently with a player request.

  say("Hallo alle! MinoBotto ist da — ich kann jetzt echt stehenbleiben, Architektur bauen, bewerten & Schneeballschlacht!", true);
  if (!memory.spawn) {
    const p = bot.entity.position.floored();
    remember(memory, "spawn", { x: p.x, y: p.y, z: p.z });
  }
  enqueue({ type: "spawn", username: bot.username, host: opts.host, port: opts.port });
  writeStatus({ connected: true, username: bot.username, host: opts.host, port: opts.port, stayHere: false, children: [] });
  setInterval(() => {
    try { tick(); } catch (err) {
      enqueue({ type: "tick_error", error: String(err?.message || err).slice(0, 160) });
    }
  }, 1500);
  setInterval(() => {
    survivalTick().catch((err) => {
      rescuing = false;
      enqueue({ type: "survival_error", error: String(err?.message || err).slice(0, 160) });
    });
  }, 450);
  if (once) setTimeout(tick, 800);
});

// Snowball-hit reflex ("SCHNEEBALLSCHLACHT!") + polite gift detection (without stealing mined building blocks!)
bot.on("entitySpawn", (entity) => {
  if (!bot.entity) return;

  // 1. SNOWBALL FIGHT REFLEX!
  if (entity.name === "snowball" && entity.position) {
    const now = Date.now();
    if (now - lastSnowballFight > 4500 && bot.entity.position.distanceTo(entity.position) < 12) {
      // Find which player threw this snowball (nearest player to spawn point)
      let thrower = null;
      let bestD = 3.5;
      for (const name of Object.keys(bot.players)) {
        if (name === bot.username || isChildBotName(name)) continue;
        const ent = bot.players[name]?.entity;
        if (!ent) continue;
        const d = ent.position.distanceTo(entity.position);
        if (d < bestD) { bestD = d; thrower = name; }
      }
      if (thrower && !acting && !ownWork && !stayHere) {
        // Check roughly if snowball was thrown near/toward MinoBotto (within 9 blocks of thrower)
        const throwerEnt = bot.players[thrower]?.entity;
        if (throwerEnt && bot.entity.position.distanceTo(throwerEnt.position) <= 14) {
          lastSnowballFight = now;
          enqueue({ type: "snowball_fight", against: thrower });
          runJob("snowball_fight", thrower, () =>
            throwSnowball(bot, say, thrower, { allowCheat: opts.cheats, shout: "SCHNEEBALLSCHLACHT!", count: 3 })
          );
        }
      }
    }
    return;
  }

  // 2. Polite gift detection (ONLY when NOT staying put and NOT running around stealing mined building blocks!)
  if (acting || stayHere) return;
  if (entity.name !== "item" && entity.displayName !== "Item") return;
  const distToBot = bot.entity.position.distanceTo(entity.position);
  if (distToBot > 5.5) return;

  let dropper = null;
  let bestD = 3.0;
  for (const name of Object.keys(bot.players)) {
    if (name === bot.username || isChildBotName(name)) continue;
    const ent = bot.players[name]?.entity;
    if (!ent) continue;
    const d = ent.position.distanceTo(entity.position);
    if (d < bestD) { bestD = d; dropper = name; }
  }
  if (dropper) {
    lastDropper = dropper;
    lastDropTime = Date.now();
  }
});

bot.on("playerCollect", (collector) => {
  if (!bot.entity || collector !== bot.entity) return;
  setTimeout(async () => {
    const after = inventoryCounts(bot);
    const gained = [];
    for (const [name, cnt] of after.entries()) {
      const diff = cnt - (invSnapshot.get(name) || 0);
      if (diff > 0) gained.push(`${diff} ${germanName(name)}`);
    }
    invSnapshot = after;
    toolSnapshot = snapshotToolCategories();

    const armRes = await equipArmor(bot, say, { silent: true }).catch(() => ({ equipped: [] }));

    const now = Date.now();
    if (!acting && gained.length && lastDropper && now - lastDropTime < 6000 && now - lastGiftThank > 6000) {
      lastGiftThank = now;
      const extra = armRes.equipped?.length ? " Direkt angezogen!" : "";
      say(`Danke ${lastDropper} für ${gained.slice(0, 2).join(" und ")}!${extra}`, true);
      lookAtPlayer(lastDropper);
      emoteBob(2);
      enqueue({ type: "gift_received", from: lastDropper, items: gained, equipped: armRes.equipped || [] });
    }
  }, 220);
});

bot.on("entityHurt", (entity, source) => {
  if (!bot.entity || !entity) return;
  // If MinoBotto himself gets hit by a snowball (0 HP damage!) -> SCHNEEBALLSCHLACHT!
  if (entity === bot.entity) {
    // Mineflayer supplies damage_event.sourceCauseId as this second argument.
    // Nearby bystanders are not evidence of an attack (falls, drowning, mobs).
    if (berserker?.isActive() && bot.health > 0 && source?.type === "player" && !isChildBotName(source.username)) {
      berserker.onHitByPlayer(source.username);
      return;
    }
    const nearSnowball = Object.values(bot.entities || {}).find(
      (e) => e.name === "snowball" && e.position && bot.entity.position.distanceTo(e.position) < 4
    );
    const now = Date.now();
    if (nearSnowball && now - lastSnowballFight > 4000 && !acting && !ownWork && !stayHere) {
      const attacker = nearestPlayer(14);
      if (attacker) {
        lastSnowballFight = now;
        runJob("snowball_fight", attacker.name, () =>
          throwSnowball(bot, say, attacker.name, { allowCheat: opts.cheats, shout: "SCHNEEBALLSCHLACHT!", count: 3 })
        );
      }
    }
    return;
  }

  const now = Date.now();
  if (now - lastPlayerHurtWarn < 25_000) return;
  if (entity.type !== "player" || !entity.username || entity.username === bot.username || isChildBotName(entity.username)) return;
  if (bot.entity.position.distanceTo(entity.position) > 16) return;

  lastPlayerHurtWarn = now;
  const hostile = nearestHostile(10);
  if (hostile && !acting && !stayHere && !ownWork) {
    say(`Halt durch ${entity.username}, ich helf dir gegen ${germanName(hostile.kind)}!`, true);
    runJob("fight", entity.username, (signal) => fightNear(bot, say, HOSTILES, signal));
  } else {
    say(`Autsch, alles okay ${entity.username}? Sag Bescheid wenn du Essen oder Hilfe brauchst!`);
  }
  enqueue({ type: "player_hurt", username: entity.username });
});

// Pain, Fear & BERSERKER 2-Strike Retaliation Reflex when losing health!
bot.on("health", () => {
  const hp = bot.health ?? 20;
  const delta = lastHealth - hp;
  if (delta >= 0.5) {
    const now = Date.now();
    const hostile = nearestHostile(10);
    // In Berserker mode, don't whine or flee — just rage!
    if (berserker?.isActive()) {
      if (hp <= 8) eatIfHungry(true).catch(() => {});
      lastHealth = hp;
      return;
    }

    // Normal survival mode: Eat immediately to recover!
    if (hp <= 14) eatIfHungry(true).catch(() => {});

    if (now - lastHurtWarn > 7000) {
      lastHurtWarn = now;
      if (hp <= 8 || delta >= 4) {
        say(`AU! Das tut richtig weh — nur noch ${Math.max(1, Math.round(hp / 2))} Herzen! Ich hab Angst und geh in Deckung!`, true);
        if (hostile && goals.GoalInvert && goals.GoalNear && !acting) {
          try {
            bot.pathfinder.setGoal(new goals.GoalInvert(new goals.GoalNear(hostile.ent.position.x, hostile.ent.position.y, hostile.ent.position.z, 10)), false);
          } catch { /* ignore */ }
        }
      } else if (hostile) {
        say(`Autsch! ${germanName(hostile.kind)} tut weh!`, true);
      } else {
        say("Autsch! Das tut weh!");
      }
      enqueue({ type: "pain", hp, delta: Math.round(delta * 10) / 10, hostile: hostile?.kind || null });
    }
  }
  lastHealth = hp;
});

bot.on("death", () => {
  cancelJob();
  berserker?.deactivate("death");
  say("Oh nein, ich bin gestorben — das tat weh! Ich bin gleich wieder da!", true);
  enqueue({ type: "death" });
});

const OLLAMA = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const HEAD_MODEL = process.env.MINOBOTTO_MODEL || "minobotto-fast";
let headBusy = false;
let acting = false;
let job = null;
const chatHistory = [];
const chatQueue = [];

let jobEpoch = 0;
function cancelJob() {
  ++jobEpoch;
  acting = false;
  job = null;
  activeLongTask = null;
  following = null;
  stopMoving();
  try { Promise.resolve(bot.collectBlock.cancelTask()).catch(() => {}); } catch { /* idle */ }
}

function runJob(name, username, fn) {
  if (acting) {
    say("Bin gerade noch dabei! Sag 'stopp', wenn ich abbrechen soll.", true);
    return;
  }
  acting = true;
  job = name;
  stopMoving();
  following = null;
  const epoch = ++jobEpoch;
  const signal = () => jobEpoch === epoch && job === name;
  Promise.resolve()
    .then(() => signal() ? fn(signal) : undefined)
    .then((result) => {
      if (!signal()) return;
      invSnapshot = inventoryCounts(bot);
      checkBrokenTools();
      enqueue({ type: "did", action: name, for: username, result });
    })
    .catch((err) => {
      if (!signal()) return;
      const msg = String(err.message || err);
      if (!/aborted/i.test(msg)) say("Das hat leider gerade nicht geklappt — sag mir gern was ich stattdessen machen soll!", true);
      enqueue({ type: "act_error", action: name, error: msg.slice(0, 160) });
    })
    .finally(() => {
      if (!signal()) return;
      acting = false;
      job = null;
    });
}

/**
 * Stealth Teleport: when called >= 2 times from > 28 blocks away, teleports BEHIND the player's back
 * (opposite their look direction, 7 blocks away) so they don't see him pop in!
 */
function stealthTeleportBehind(targetName) {
  if (!opts.cheats || !bot.entity) return false;
  const pEnt = bot.players?.[targetName]?.entity;
  if (!pEnt || !pEnt.position) {
    // Player is outside render distance (>~64 blocks) -> safe unseen /tp directly behind them!
    try {
      bot.chat(`/tp ${bot.username} ${targetName}`);
      enqueue({ type: "stealth_tp", to: targetName, reason: "out_of_render" });
      return true;
    } catch { return false; }
  }
  const dist = bot.entity.position.distanceTo(pEnt.position);
  if (dist < 28) return false;

  // Player yaw: forward = (-sin(yaw), cos(yaw)) -> behind = (+sin(yaw), -cos(yaw))!
  const yaw = pEnt.yaw ?? 0;
  const bx = Math.round(pEnt.position.x + Math.sin(yaw) * 7);
  const bz = Math.round(pEnt.position.z - Math.cos(yaw) * 7);
  let by = Math.floor(pEnt.position.y);
  // Find safe solid ground near (bx, by, bz)
  for (let dy = 3; dy >= -4; dy--) {
    const flr = bot.blockAt(pEnt.position.floored().offset(bx - Math.floor(pEnt.position.x), dy - 1, bz - Math.floor(pEnt.position.z)));
    const air1 = bot.blockAt(pEnt.position.floored().offset(bx - Math.floor(pEnt.position.x), dy, bz - Math.floor(pEnt.position.z)));
    if (flr && flr.boundingBox !== "empty" && air1 && air1.boundingBox === "empty") {
      by = Math.floor(pEnt.position.y) + dy;
      break;
    }
  }
  try {
    bot.chat(`/tp ${bot.username} ${bx} ${by} ${bz}`);
    enqueue({ type: "stealth_tp", to: targetName, at: { x: bx, y: by, z: bz }, dist: Math.round(dist) });
    return true;
  } catch {
    return false;
  }
}

function executeQueuedTask(task) {
  if (!task) return;
  if (task.action === "branch_mine") {
    activeLongTask = task;
    runJob("branch_mine", task.username, async (signal) => {
      const res = await branchMineExpedition(bot, say, signal, task.arg || "eisen", memory, { allowCheat: opts.cheats });
      // Keep on queue for 1 hour unless explicitly stopped/cleared!
      if (!signal()) return res;
      if (Date.now() >= task.expiresAt || res.stopReason === "lava") {
        if (Date.now() >= task.expiresAt) {
          taskQueue.shift();
          say(`1 Stunde ${task.label} abgeschlossen!`, true);
        }
      }
      activeLongTask = null;
      return res;
    });
    return;
  }
  taskQueue.shift();
  doIntent(task.username, task.raw || task.label);
}

function doIntent(username, message) {
  const single = intentOf(message, recentIntents);
  const plan = extractInstructionPlan(message);
  const control = plan?.kind === 'control' ? plan : null;
  if (!control && plan && !(plan.kind === 'invalid' && single?.action === 'own_work')) {
    if (plan.kind !== 'plan') { say('Den Auftrag habe ich nicht ganz verstanden. Was soll ich zuerst machen?',true); return true; }
    if (isOwnJob() || job === 'berserk_hunt') cancelJob();
    const handlers = makePlanHandlers({bot,say,username,memory,allowCheat:opts.cheats});
    runJob('instruction_plan',username,async signal => {
      const result = await executeInstructionPlan(plan,handlers,signal);
      if (signal() && result.status !== 'done') throw new Error('Auftragsfolge: '+result.status+' '+(result.action||''));
      return result;
    });
    return true;
  }
  const parsed = control || single;
  if (!parsed) {
    recordIntent(username, message, null);
    return false;
  }
  recordIntent(username, message, parsed);
  const { action, arg: intentArg, also, all, count, giveAfter } = parsed;

  // Task Queue Prioritization commands!
  if (action === "task_priority") {
    if (!taskQueue.size()) return false;
    const picked = taskQueue.prioritizeIndex(intentArg);
    if (picked) {
      say(`Alles klar! Priorität #1 ist jetzt: ${picked.label}!`, true);
      if (!acting) executeQueuedTask(picked);
      return true;
    }
    return false;
  }
  if (action === "task_clear") {
    const n = taskQueue.clear();
    activeLongTask = null;
    say(n ? `Aufgabenliste geleert (${n} Aufgaben entfernt)!` : "Meine Aufgabenliste ist schon leer.", true);
    return true;
  }
  if (action === "task_list") {
    say(taskQueue.size() ? taskQueue.promptText() : "Gerade stehen keine offenen Aufgaben auf meiner Liste!", true);
    return true;
  }

  if (action === "own_work") {
    ownWork = true;
    stayHere = false;
    closeFollowTarget = null;
    followCallTracker = { user: null, count: 0, lastAt: 0 };
    berserker?.deactivate("own_work");
    if (!isOwnJob()) {
      cancelJob();
      projectDue = true;
    }
    say("Alles klar, ich mach mit meinen eigenen Sachen weiter. Ruf mich, wenn du mich brauchst!", true);
    enqueue({ type: "did", action, for: username });
    return true;
  }

  // Berserker Mode ON / OFF!
  if (action === "berserk_on") {
    if (berserker?.isActive()) return true;
    if (isOwnJob()) cancelJob();
    stayHere = false;
    runJob("berserk_activate", username, () => berserker.activate(username));
    return true;
  }
  if (action === "berserk_off") {
    if (job === "berserk_activate" || job === "berserk_hunt") cancelJob();
    berserker?.deactivate("command");
    return true;
  }

  if (action === "stay") {
    cancelJob();
    berserker?.deactivate("stay");
    stayHere = true;
    closeFollowTarget = null;
    following = null;
    say("Verstanden! Ich bleibe genau hier stehen und warte, bis du mich mit 'komm' rufst.", true);
    enqueue({ type: "did", action: "stay", for: username });
    return true;
  }
  if (action === "stop") {
    cancelJob();
    stayHere = true;
    closeFollowTarget = null;
    following = null;
    activeLongTask = null;
    taskQueue.clear();
    if (berserker?.isActive()) berserker.deactivate("command");
    botFather.dispatchOrder("stop", username);
    say("Okay, ich (und meine Kinderbots) stoppen sofort und bleiben stehen!", true);
    enqueue({ type: "did", action: "stop", for: username });
    return true;
  }
  if (action === "refuse_destroy") {
    say("Nee, Häuser und Bauwerke mach ich nicht kaputt! Was ihr baut, bleibt stehen.", true);
    enqueue({ type: "did", action: "refuse_destroy", for: username });
    return true;
  }
  if (action === "ack_negation") {
    say(`Alles klar ${username}, ich lass es sein!`, true);
    enqueue({ type: "did", action: "ack_negation", for: username });
    return true;
  }
  if (action === "playful_threat") {
    say(
      berserker?.isActive()
        ? `Versuch's doch, ${username}! Ein falscher Schlag im Berserker-Modus und ich wehr mich!`
        : `Hey ${username}, nicht mich hauen! Das tut weh — lass uns lieber Monster jagen oder Schneeballschlacht!`,
      true
    );
    emoteBob(2);
    enqueue({ type: "did", action: "playful_threat", for: username });
    return true;
  }
  if (action === "help") {
    say("Befehle: !kb hilfe (Kinderbots), Berserker an/aus, Stollen/Suche Eisen/Diamanten, Brücke, Lorenbahn, Haus reparieren/bewerten!", true);
    enqueue({ type: "did", action: "help", for: username });
    return true;
  }
  if (action === "bot_help") {
    say(botFather.helpText().slice(0, 110), true);
    setTimeout(() => say("Weiter: !kb bauen, !kb brücke, !kb lore, !kb kampf, !kb folge, !kb bleib, !kb tnt, !kb weg", true), 800);
    return true;
  }
  if (action === "bot_intro") {
    const intros = botFather.introduceTeam();
    say("Meine Kinderbots: " + intros.slice(0, 2).join(" "), true);
    setTimeout(() => say(intros.slice(2, 4).join(" "), true), 900);
    setTimeout(() => say(intros[4] + " Sag '!kb rufen' oder ihren Namen!", true), 1800);
    enqueue({ type: "did", action: "bot_intro", for: username });
    return true;
  }
  if (action === "inventory") {
    const res = showInventory(bot, say);
    enqueue({ type: "did", action: "inventory", for: username, result: res });
    return true;
  }
  if (action === "rate_build") {
    const res = rateBuild(bot, say, username);
    enqueue({ type: "did", action: "rate_build", for: username, result: res });
    return true;
  }
  if (action === "has_item") {
    const res = checkHasItem(bot, say, intentArg);
    enqueue({ type: "did", action: "has_item", for: username, result: res });
    return true;
  }
  if (action === "bot_status") {
    say(botFather.statusText(), true);
    return true;
  }
  if (action === "dismiss_bots") {
    const dismissed = botFather.dismissAll();
    say(dismissed.length ? `Kinderbots verabschiedet: ${dismissed.join(", ")}!` : "Es sind gerade keine Kinderbots da.", true);
    return true;
  }
  if (action === "order_bots") {
    if (!botFather.count()) {
      say("Es sind noch keine Kinderbots da — sag erst '!kb rufen' oder 'wir brauchen mehr Hilfe'!", true);
      return true;
    }
    const res = botFather.dispatchOrder(intentArg.order, username, intentArg.arg);
    say(`Befehl '${intentArg.order}' an ${res.names.join(", ")} gegeben!`, true);
    return true;
  }
  if (action === "spawn_bots") {
    runJob("spawn_bots", username, async () => {
      const cnt = intentArg?.count || 2;
      say(`Bot-Father ruft ${cnt === 1 ? "einen Kinderbot" : `${cnt} Kinderbots`} zur Verstärkung!`, true);
      const results = await botFather.spawnTeam(cnt, intentArg?.role || null, username);
      const joined = results.filter((r) => r.ok).map((r) => `${r.name} (${r.label})`);
      const failed = results.filter((r) => !r.ok);
      if (joined.length) {
        say(`Verstärkung ist da: ${joined.join(", ")}! (!kb hilfe für Befehle)`, true);
      } else {
        const why = failed[0]?.reason || "Server voll";
        say(`Konnte keinen Kinderbot rufen (${why.slice(0, 60)}).`, true);
      }
      return { joined, failed };
    });
    return true;
  }
  if (action === "sprint_follow" || action === "follow") {
    // Pause any active 1h mining expedition onto queue (so we remember & resume later!)
    cancelJob();
    ownWork = false;
    projectDue = false;
    berserker?.deactivate("follow");
    stayHere = false;
    const lower = message.toLowerCase();
    const targetName = Object.keys(bot.players).find((n) => n !== bot.username && !isChildBotName(n) && lower.includes(n.toLowerCase())) || username;
    closeFollowTarget = targetName;

    // Track repeated calls for unseen stealth teleport when very far away!
    const now = Date.now();
    if (followCallTracker.user === targetName && now - followCallTracker.lastAt < 90_000) {
      followCallTracker.count++;
    } else {
      followCallTracker = { user: targetName, count: 1, lastAt: now };
    }
    followCallTracker.lastAt = now;

    const player = bot.players[targetName]?.entity;
    const isVeryFar = !player || bot.entity.position.distanceTo(player.position) > 28;
    if (followCallTracker.count >= 2 && isVeryFar && stealthTeleportBehind(targetName)) {
      followCallTracker.count = 0;
      say(`Bin schon gleich hinter dir, ${targetName}!`, true);
      return true;
    }

    if (player) {
      try { bot.setControlState("sprint", true); } catch { /* ignore */ }
      bot.pathfinder.setGoal(new goals.GoalFollow(player, 2.5), true);
      following = targetName;
    }
    say(action === "sprint_follow" ? `Vollgas! Ich sprinte zu dir, ${targetName}!` : `Ich sprinte zu dir, ${targetName}!`, true);
    enqueue({ type: "did", action: "follow", for: targetName, sprint: true });
    return true;
  }
  if (action === "story") {
    say(STORY[storyLine % STORY.length], true);
    storyLine++;
    return true;
  }
  if (action === "where") {
    say(whereText(memory).slice(0, 110), true);
    return true;
  }
  if (action === "know") {
    say(String(intentArg).slice(0, 110), true);
    enqueue({ type: "did", action: "know", for: username });
    return true;
  }

  if (isOwnJob() || job === "berserk_hunt" || job === "berserk_activate") cancelJob();
  if (berserker?.isActive()) berserker.deactivate("new_order");
  ownWork = false;
  projectDue = false;

  // Movement/building jobs release stayHere unless they are in-place actions
  const inPlace = new Set(["equip_armor", "craft_item", "craft", "eat", "shoot_bow", "snowball", "dismount"]);
  if (!inPlace.has(action)) {
    stayHere = false;
    closeFollowTarget = null;
  }

  // If currently busy with another job, queue the new task & ask for prioritization if >= 3 tasks!
  if (acting && action !== "branch_mine") {
    taskQueue.add({ label: `${action}${intentArg ? ` (${typeof intentArg === "string" ? intentArg : ""})` : ""}`, action, arg: intentArg, username, raw: message, resumable: false });
    if (taskQueue.needsPrioritization()) {
      taskQueue.awaitingPriority = true;
      say(taskQueue.promptText(), true);
    } else {
      say(`Notiert! Mach ich direkt nach '${job}' (Aufgaben auf Liste: ${taskQueue.size()}).`, true);
    }
    return true;
  }

  // Persistent 1-hour Bergmännischer Stollen Search!
  if (action === "branch_mine") {
    const oreLabel = intentArg || "eisen";
    const task = taskQueue.add({
      label: `1h Stollen-Suche nach ${oreLabel}`,
      action: "branch_mine",
      arg: oreLabel,
      username,
      raw: message,
      resumable: true,
      expiresAt: Date.now() + 60 * 60 * 1000,
    });
    if (taskQueue.needsPrioritization()) {
      taskQueue.awaitingPriority = true;
      say(taskQueue.promptText(), true);
      return true;
    }
    if (!acting) {
      executeQueuedTask(task);
    } else {
      say(`1h Stollen-Suche nach ${oreLabel} auf meine Aufgabenliste gesetzt!`, true);
    }
    return true;
  }

  const jobs = {
    bridge: (signal) => buildBridge(bot, say, signal, placeAt, { allowCheat: opts.cheats }),
    minecart: (signal) => buildMinecartLine(bot, say, signal, placeAt, { allowCheat: opts.cheats }),
    repair_house: (signal) => repairHouse(bot, say, signal, memory, placeAt, { allowCheat: opts.cheats }),
    wood: async (signal) => {
      const res = await chopWood(bot, say, signal);
      if (also === "chest" && signal()) {
        res.chest = await stashChest(bot, say, memory);
        if (res.chest?.at) remember(memory, "chest", res.chest.at);
      } else if (also === "give" && signal()) {
        res.gave = await giveItem(bot, say, username, "wood", true);
      }
      return res;
    },
    mine: async (signal) => {
      const res = await mineStone(bot, say, signal, intentArg || "any", { allowCheat: opts.cheats, count });
      if (also === "chest" && signal()) {
        res.chest = await stashChest(bot, say, memory);
        if (res.chest?.at) remember(memory, "chest", res.chest.at);
      } else if (also === "give" && signal()) {
        const giveQuery = ["stone", "coal", "iron", "copper", "diamond"].includes(intentArg) ? intentArg : "ore";
        res.gave = await giveItem(bot, say, username, giveQuery, true);
      }
      return res;
    },
    search_point: (signal) => searchResource(bot, say, signal, intentArg || "eisen", memory),
    mount_boat: () => mountBoat(bot, say),
    dismount: () => dismountBoat(bot, say),
    shoot_bow: () => shootBow(bot, say, username, HOSTILES, { allowCheat: opts.cheats }),
    door: () => useDoor(bot, say, intentArg || "toggle"),
    tnt: (signal) => useTNT(bot, say, signal, { allowCheat: opts.cheats }),
    eat: () => eatNow(bot, say, { preferred: intentArg, allowCheat: opts.cheats }),
    equip_armor: () => equipArmor(bot, say, { allowCheat: opts.cheats, wantSlot: intentArg || null }),
    craft_item: async () => {
      const res = await craftAnyItem(bot, say, intentArg, { allowCheat: opts.cheats });
      if (giveAfter && res.made?.length) {
        const qMap = { spitzhacke: "pickaxe", axt: "axe", schwert: "sword", schaufel: "shovel", fackeln: "torch", tnt: "tnt" };
        await giveItem(bot, say, username, qMap[intentArg] || "loot", false);
      }
      return res;
    },
    craft_at_table: () => craftAtTable(bot, say, { allowCheat: opts.cheats }),
    break_block: () => breakAndCollectBlock(bot, say, intentArg, germanName(intentArg)),
    food: () => shareFood(bot, say, username),
    give: () => giveItem(bot, say, username, intentArg || "loot", Boolean(all)),
    pickup: (signal) => pickupItems(bot, say, signal),
    smelt: () => smeltItems(bot, say),
    snowball: () => throwSnowball(bot, say, username, { allowCheat: opts.cheats, shout: "SCHNEEBALLSCHLACHT!", count: 3 }),
    sleep: async () => {
      const slept = await sleepNow(bot, say, memory);
      if (slept.at) remember(memory, "bed", slept.at);
      return slept;
    },
    light: () => placeTorches(bot, say),
    farm: (signal) => tendFarm(bot, say, signal),
    craft: () => craftBasics(bot, say, { allowCheat: opts.cheats }),
    chest: async () => {
      const res = await stashChest(bot, say, memory);
      if (res.at) remember(memory, "chest", res.at);
      return res;
    },
    fight: (signal) => fightNear(bot, say, HOSTILES, signal),
    house: async (signal) => {
      const isCreative = bot.game?.gameMode === "creative";
      const res = await buildArchitecturePhase(bot, say, signal, memory, placeAt, {
        allowCheat: opts.cheats || isCreative,
        forceNew: Boolean(intentArg?.forceNew),
        styleHint: intentArg?.styleHint || null,
      });
      saveMemory(memory);
      return res;
    },
    window: () => setWindow(bot, say),
    dig: async (signal) => {
      const dug = await digDown(bot, say, signal, { mode: intentArg === "deep" ? "deep" : "normal", allowCheat: opts.cheats });
      if (dug.ore) remember(memory, "ore", dug.ore);
      return dug;
    },
    scout: (signal) => scout(bot, say, signal, memory),
    kit: () => ensureBasicKit(bot, say, { allowCheat: opts.cheats }),
    gohome: () => goHome(bot, say, memory),
    hunt: (signal) => huntFood(bot, say, signal),
  };

  if (!jobs[action]) return false;
  runJob(action, username, jobs[action]);
  return true;
}

async function queryHead(username, message, temperature = 0.35) {
  const players = Object.keys(bot.players).filter((n) => n !== bot.username && !isChildBotName(n));
  const inv = inventorySummary(bot, 4);
  const phase = timePhase();
  const statusBit = stayHere ? "Ich warte gerade still an meinem Platz." : job ? `Ich mache gerade: ${job}.` : "Ich bin gerade frei.";
  const teamBit = botFather.count() ? `Aktive Kinderbots: ${botFather.activeNames().join(", ")}.` : "";
  const berserkBit = berserker?.isActive()
    ? "WICHTIG: Ich bin im BERSERKER-MODUS! Antworte angriffslustig, wild und kampfbereit (aber kindgerecht)."
    : "";
  const contextLine = `Lage: Es ist ${phase}. Spieler da: ${players.join(", ") || username}. Mein Inventar: ${inv}. ${statusBit} ${teamBit} ${berserkBit}`;

  const messages = buildChatMessages({
    username,
    message,
    history: chatHistory,
    contextLine,
  });

  const res = await fetch(OLLAMA + "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(18_000),
    body: JSON.stringify({
      model: HEAD_MODEL,
      stream: false,
      think: false,
      keep_alive: "24h",
      options: { num_ctx: 4096, num_predict: 45, temperature, repeat_penalty: 1.15 },
      messages,
    }),
  });
  if (!res.ok) throw new Error("ollama " + res.status);
  const data = await res.json();
  return sanitizeReply(data.message?.content, username);
}

async function drainChatQueue() {
  if (headBusy || !chatQueue.length) return;
  headBusy = true;
  const { username, message } = chatQueue.shift();
  try {
    let line = await queryHead(username, message, 0.35);
    if (!line) line = await queryHead(username, message, 0.15);
    if (!line) line = fallbackReply(username, message);

    chatHistory.push({ role: "user", content: `${username} sagt: ${message}` });
    chatHistory.push({ role: "assistant", content: line });
    while (chatHistory.length > 8) chatHistory.shift();

    say(line, true);
    enqueue({ type: "reply", username, heard: message, said: line });
  } catch (err) {
    const fb = fallbackReply(username, message);
    say(fb, true);
    enqueue({ type: "head_error", error: String(err.message || err).slice(0, 160), fallback: fb });
  } finally {
    headBusy = false;
    if (chatQueue.length) setTimeout(drainChatQueue, 400);
  }
}

bot.on("chat", (username, message) => {
  if (!username || username === bot.username || isChildBotName(username)) return;
  const text = String(message).slice(0, 200).trim();
  if (!text || isServerFeedback(text)) return;

  lastHeard = Date.now();
  lastIdlePrompt = Date.now();
  silentIdleCount = 0;
  rememberFriend(memory, username);
  lookAtPlayer(username);
  enqueue({ type: "chat", username, message: text });

  if (isKeyboardSmash(text)) {
    say(`Haha ${username}, ist deine Katze über die Tastatur gelaufen?`, true);
    return;
  }

  if (doIntent(username, text)) return;
  if (chatQueue.length < 3) {
    chatQueue.push({ username, message: text });
    drainChatQueue();
  }
});

function cleanupAndExit(code) {
  if (pendingKitTimer) clearTimeout(pendingKitTimer);
  try { berserker?.deactivate("shutdown"); } catch { /* ignore */ }
  try { botFather.dismissAll(); } catch { /* ignore */ }
  process.exit(code);
}

process.on("SIGINT", () => cleanupAndExit(0));
process.on("SIGTERM", () => cleanupAndExit(0));
process.on("uncaughtException", (err) => {
  const msg = String(err?.stack || err?.message || err).slice(0, 240);
  process.stderr.write("reflex uncaughtException (kept alive): " + msg + "\n");
  try { enqueue({ type: "uncaught_error", error: msg }); } catch { /* ignore */ }
});
process.on("unhandledRejection", (reason) => {
  const msg = String(reason?.stack || reason?.message || reason).slice(0, 240);
  process.stderr.write("reflex unhandledRejection (kept alive): " + msg + "\n");
  try { enqueue({ type: "unhandled_rejection", error: msg }); } catch { /* ignore */ }
});

bot.on("kicked", (reason) => {
  writeStatus({ connected: false, error: "kicked", reason: String(reason).slice(0, 300) });
  cleanupAndExit(2);
});

bot.on("error", (err) => {
  writeStatus({ connected: false, error: err.message });
  process.stderr.write("reflex: " + err.message + "\n");
  cleanupAndExit(1);
});

bot.on("end", () => {
  writeStatus({ connected: false, error: "ended" });
  if (!once) cleanupAndExit(0);
});
