/**
 * MinoBotto Mining Engineering, Infrastructure & Persistent Task Queue:
 * - Bergmännischer Branch-Mining Stollen (1h persistent search for iron/diamonds/coal/gold/copper)
 * - Minecart track & Minecart builder (rails + powered rails + redstone torches + minecart)
 * - 3-wide Bridge builder with railings & lanterns across water/ravines
 * - Resumable Task Queue with player prioritization when >= 3 tasks accumulate!
 */
import { Vec3 } from "vec3";
import pathfinderPkg from "mineflayer-pathfinder";
import { germanName } from "./chat.mjs";
import { digDown, equipBestToolFor, cheatGive, PICK_ORDER, saveMemory } from "./life.mjs";

const { Movements, goals } = pathfinderPkg;

const PASSABLE = new Set([
  "air", "cave_air", "void_air", "short_grass", "tall_grass", "grass", "fern", "large_fern",
  "dandelion", "poppy", "snow", "torch", "wall_torch", "rail", "powered_rail", "redstone_torch", "vine",
]);

const LIQUID = new Set(["water", "flowing_water", "lava", "flowing_lava"]);

function isPassable(b) {
  return Boolean(b && (PASSABLE.has(b.name) || b.boundingBox === "empty"));
}
function isLava(b) { return Boolean(b && b.name.includes("lava")); }
function isLiquid(b) { return Boolean(b && (LIQUID.has(b.name) || b.name.includes("lava") || b.name.includes("water"))); }

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function countInv(bot, name) {
  return (bot.inventory?.items?.() || []).filter((i) => i.name === name).reduce((s, i) => s + i.count, 0);
}

/**
 * Persistent Task Queue with Player Prioritization!
 * Holds long-running goals (e.g. 1-hour diamond/iron search) and paused tasks.
 */
export class TaskQueue {
  constructor() {
    this.items = []; // [{ id, label, action, arg, username, createdAt, expiresAt, resumable }]
    this.awaitingPriority = false;
  }

  add(task) {
    // Deduplicate same action+arg
    const exists = this.items.find((t) => t.action === task.action && JSON.stringify(t.arg) === JSON.stringify(task.arg));
    if (exists) {
      exists.expiresAt = task.expiresAt || exists.expiresAt;
      return exists;
    }
    const entry = {
      id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      createdAt: Date.now(),
      expiresAt: task.expiresAt || (Date.now() + 60 * 60 * 1000),
      resumable: Boolean(task.resumable),
      ...task,
    };
    this.items.push(entry);
    return entry;
  }

  pruneExpired() {
    const now = Date.now();
    this.items = this.items.filter((t) => !t.expiresAt || t.expiresAt > now);
  }

  size() {
    this.pruneExpired();
    return this.items.length;
  }

  peek() {
    this.pruneExpired();
    return this.items[0] || null;
  }

  shift() {
    this.pruneExpired();
    return this.items.shift() || null;
  }

  prioritizeIndex(oneBasedIdx) {
    this.pruneExpired();
    const idx = oneBasedIdx - 1;
    if (idx < 0 || idx >= this.items.length) return null;
    const [picked] = this.items.splice(idx, 1);
    this.items.unshift(picked);
    this.awaitingPriority = false;
    return picked;
  }

  clear() {
    const n = this.items.length;
    this.items = [];
    this.awaitingPriority = false;
    return n;
  }

  needsPrioritization() {
    this.pruneExpired();
    return this.items.length >= 3;
  }

  promptText() {
    this.pruneExpired();
    const list = this.items.slice(0, 4).map((t, i) => `${i + 1}) ${t.label}`).join(", ");
    return `Ich hab ${this.items.length} Aufgaben: ${list} — was soll ich ZUERST machen? (Sag 1, 2, 3 oder 'liste löschen')`;
  }
}

/**
 * Optimal Minecraft 1.21 ore Y-levels and matching block names.
 */
export const ORE_SPECS = {
  diamant: { targetY: -58, blocks: ["diamond_ore", "deepslate_diamond_ore"], drops: ["diamond"], label: "Diamanten" },
  eisen: { targetY: 16, blocks: ["iron_ore", "deepslate_iron_ore"], drops: ["raw_iron"], label: "Eisen" },
  kohle: { targetY: 48, blocks: ["coal_ore", "deepslate_coal_ore"], drops: ["coal"], label: "Kohle" },
  kupfer: { targetY: 48, blocks: ["copper_ore", "deepslate_copper_ore"], drops: ["raw_copper"], label: "Kupfer" },
  gold: { targetY: -16, blocks: ["gold_ore", "deepslate_gold_ore"], drops: ["raw_gold"], label: "Gold" },
  erz: { targetY: 16, blocks: ["diamond_ore", "deepslate_diamond_ore", "iron_ore", "deepslate_iron_ore", "coal_ore", "deepslate_coal_ore", "gold_ore", "deepslate_gold_ore", "copper_ore", "deepslate_copper_ore"], drops: ["diamond", "raw_iron", "coal", "raw_gold", "raw_copper"], label: "Erz" },
};

async function digTunnelCell(bot, pos, signal) {
  const b = bot.blockAt(pos);
  if (!b || isPassable(b)) return { ok: true, dug: false };
  if (b.name === "bedrock") return { ok: false, reason: "bedrock" };
  if (isLava(b)) return { ok: false, reason: "lava" };
  if (isLiquid(b)) return { ok: false, reason: "water" };
  await equipBestToolFor(bot, b);
  try {
    bot.pathfinder?.setGoal?.(null);
    await bot.dig(b);
    return { ok: true, dug: true };
  } catch {
    return { ok: false, reason: "dig_fail" };
  }
}

async function walkOneStep(bot, targetPos, signal) {
  const center = new Vec3(targetPos.x + 0.5, targetPos.y, targetPos.z + 0.5);
  if (typeof bot.setControlState === "function") {
    try {
      if (typeof bot.lookAt === "function") await bot.lookAt(center.offset(0, 0.8, 0), true);
      bot.setControlState("forward", true);
      const end = Date.now() + 1400;
      while (Date.now() < end && signal()) {
        const p = bot.entity.position;
        if (Math.hypot(p.x - center.x, p.z - center.z) < 0.45) {
          bot.clearControlStates();
          return true;
        }
        await sleep(70);
      }
      bot.clearControlStates();
    } catch {
      try { bot.clearControlStates(); } catch { /* ignore */ }
    }
  }
  const p = bot.entity.position;
  if (Math.hypot(p.x - center.x, p.z - center.z) < 0.7) return true;
  if (bot.pathfinder?.goto) {
    try {
      await bot.pathfinder.goto(new goals.GoalBlock(targetPos.x, targetPos.y, targetPos.z));
      return true;
    } catch { return false; }
  }
  return false;
}

/**
 * Vein-mines any exposed target ores within reach (3.8 blocks) of current tunnel position!
 */
async function mineExposedVein(bot, targetBlockSet, signal) {
  let oresMined = 0;
  for (let round = 0; round < 8 && signal(); round++) {
    const ore = bot.findBlock({ matching: (b) => b && targetBlockSet.has(b.name), maxDistance: 4 });
    if (!ore || bot.entity.position.distanceTo(ore.position) > 4.2) break;
    const res = await digTunnelCell(bot, ore.position, signal);
    if (!res.ok) break;
    if (res.dug) oresMined++;
  }
  return oresMined;
}

/**
 * Bergmännischer Stollen- & Querschlag-Suchalgorithmus (Branch Mining):
 * 1. Reaches optimal Y-level via safe 3-tall staircase if currently too high.
 * 2. Drives a 1x2 Main Haulage Stollen (Hauptstollen) with torches every 7 blocks.
 * 3. Every 3 blocks, cuts perpendicular side-branches (Querschläge, 2 solid blocks apart = 100% ore exposure!).
 * 4. Vein-mines every discovered ore cluster and saves coordinates to memory.json.
 * Runs in resumable segments so MinoBotto can search persistently for up to 1 hour!
 */
export async function branchMineExpedition(bot, say, signal, oreKey = "eisen", mem = null, opts = {}) {
  const { allowCheat = true, segmentSteps = 12, branchLen = 6 } = opts;
  const spec = ORE_SPECS[oreKey] || ORE_SPECS.erz;
  const targetSet = new Set(spec.blocks);

  // Provision pickaxe & torches if cheats allowed
  if (!bot.inventory.items().some((i) => PICK_ORDER.includes(i.name)) && allowCheat) {
    await cheatGive(bot, "iron_pickaxe", 1);
  }
  if (countInv(bot, "torch") < 4 && allowCheat) {
    await cheatGive(bot, "torch", 16);
  }

  const startY = bot.entity.position.floored().y;
  // Step 1: If significantly above optimal ore depth, dig a staircase down first!
  if (startY > spec.targetY + 10) {
    say(`Bergmanns-Suche nach ${spec.label}: Ich grabe erst eine Treppe Richtung Tiefe Y=${spec.targetY}!`, true);
    const stairSteps = Math.min(28, startY - spec.targetY);
    const stairRes = await digDown(bot, say, signal, {
      mode: spec.targetY < 0 ? "deep" : "normal",
      targetY: spec.targetY,
      maxSteps: stairSteps,
      allowCheat,
    });
    if (!signal()) return { phase: "staircase", ...stairRes, oresMined: 0 };
  }

  say(`Stollen-Suche nach ${spec.label} (Y=${bot.entity.position.floored().y}): Hauptstollen + Querschläge alle 3 Blöcke!`, true);

  const [dx, dz] = [1, 0]; // Main haulage heading (+X)
  let mainSteps = 0;
  let branchesCut = 0;
  let oresMined = 0;
  let stopReason = "segment_done";

  for (let s = 0; s < segmentSteps && signal(); s++) {
    const feet = bot.entity.position.floored();
    const nx = feet.x + dx;
    const nz = feet.z + dz;

    // Check floor & ceiling hazards
    const floor = bot.blockAt(new Vec3(nx, feet.y - 1, nz));
    const ceil = bot.blockAt(new Vec3(nx, feet.y + 2, nz));
    if (isLava(floor) || isLava(ceil)) {
      stopReason = "lava";
      say("Vorsicht Lava im Stollen! Ich stoppe hier sicher.", true);
      break;
    }
    if (!floor || isPassable(floor)) {
      // Bridge small tunnel floor gap safely with cobble!
      const cobble = bot.inventory.items().find((i) => i.name === "cobblestone" || i.name === "cobbled_deepslate");
      const support = bot.blockAt(new Vec3(feet.x, feet.y - 1, feet.z));
      if (cobble && support && !isPassable(support)) {
        try {
          await bot.equip(cobble, "hand");
          await bot.placeBlock(support, new Vec3(dx, 0, dz));
        } catch { stopReason = "gap"; break; }
      } else {
        stopReason = "gap";
        break;
      }
    }

    // Dig 1x2 tunnel cell (head + feet)
    const rHead = await digTunnelCell(bot, new Vec3(nx, feet.y + 1, nz), signal);
    const rFeet = await digTunnelCell(bot, new Vec3(nx, feet.y, nz), signal);
    if (!rHead.ok || !rFeet.ok) {
      stopReason = !rHead.ok ? rHead.reason : rFeet.reason;
      break;
    }

    const stepped = await walkOneStep(bot, new Vec3(nx, feet.y, nz), signal);
    if (!stepped) { stopReason = "stuck"; break; }
    mainSteps++;

    // Place torch every 6 blocks in the main stollen
    if (mainSteps % 6 === 0) {
      const torch = bot.inventory.items().find((i) => i.name === "torch");
      const curFloor = bot.blockAt(new Vec3(nx, feet.y - 1, nz));
      if (torch && curFloor && !isPassable(curFloor)) {
        try { await bot.equip(torch, "hand"); await bot.placeBlock(curFloor, new Vec3(0, 1, 0)); } catch { /* ignore */ }
      }
    }

    // Vein-mine any exposed ores
    oresMined += await mineExposedVein(bot, targetSet, signal);

    // Every 3 blocks: dig perpendicular side-branch (Querschlag) alternating Left (-Z) and Right (+Z)!
    if (mainSteps % 3 === 0 && signal()) {
      const sideZ = (mainSteps % 6 === 0) ? 1 : -1;
      const junction = bot.entity.position.floored();
      for (let bStep = 1; bStep <= branchLen && signal(); bStep++) {
        const bx = junction.x;
        const bz = junction.z + sideZ * bStep;
        const bFloor = bot.blockAt(new Vec3(bx, junction.y - 1, bz));
        if (!bFloor || isPassable(bFloor) || isLava(bFloor)) break;
        const bh = await digTunnelCell(bot, new Vec3(bx, junction.y + 1, bz), signal);
        const bf = await digTunnelCell(bot, new Vec3(bx, junction.y, bz), signal);
        if (!bh.ok || !bf.ok) break;
        if (!(await walkOneStep(bot, new Vec3(bx, junction.y, bz), signal))) break;
        oresMined += await mineExposedVein(bot, targetSet, signal);
      }
      branchesCut++;
      // Return to main tunnel junction
      try {
        await bot.pathfinder.goto(new goals.GoalBlock(junction.x, junction.y, junction.z));
      } catch { /* stay in branch */ }
    }
  }

  const endPos = bot.entity.position.floored();
  if (mem) {
    mem.stollen = { ore: oreKey, x: endPos.x, y: endPos.y, z: endPos.z, t: Date.now() };
    saveMemory(mem);
  }

  say(
    oresMined > 0
      ? `Stollen-Abschnitt fertig! ${mainSteps}m Hauptstollen, ${branchesCut} Querschläge, ${oresMined}x ${spec.label} abgebaut!`
      : `Stollen-Abschnitt fertig (${mainSteps}m + ${branchesCut} Querschläge bei Y=${endPos.y}). Ich suche weiter nach ${spec.label}!`,
    true
  );

  return { mainSteps, branchesCut, oresMined, endY: endPos.y, stopReason, ore: oreKey };
}

/**
 * Builds a real Minecart rail line (rails + powered rails + redstone torch boost)
 * and places a ready-to-ride Minecart on the track!
 */
export async function buildMinecartLine(bot, say, signal, placeAtFn, opts = {}) {
  const { allowCheat = true, length = 12 } = opts;

  if (allowCheat) {
    if (countInv(bot, "rail") < length) await cheatGive(bot, "rail", length);
    if (countInv(bot, "powered_rail") < 4) await cheatGive(bot, "powered_rail", 4);
    if (countInv(bot, "redstone_torch") < 4) await cheatGive(bot, "redstone_torch", 4);
    if (countInv(bot, "minecart") < 1) await cheatGive(bot, "minecart", 1);
    if (countInv(bot, "cobblestone") < length) await cheatGive(bot, "cobblestone", 16);
  }

  if (countInv(bot, "rail") < 3) {
    say("Für eine Lorenbahn brauche ich Schienen (Eisen + Stöcke) und ein Minecart!", true);
    return { railsPlaced: 0, cartPlaced: false, reason: "no_rails" };
  }

  const start = bot.entity.position.floored();
  const yaw = bot.entity.yaw ?? 0;
  const fx = -Math.sin(yaw);
  const fz = Math.cos(yaw);
  const [dx, dz] = Math.abs(fx) >= Math.abs(fz) ? [fx >= 0 ? 1 : -1, 0] : [0, fz >= 0 ? 1 : -1];

  say(`Ich baue eine ${length}-Blöcke-Lorenbahn mit Antriebsschienen und Minecart!`, true);

  let railsPlaced = 0;
  let firstRailPos = null;

  for (let i = 1; i <= length && signal(); i++) {
    const rx = start.x + dx * i;
    const ry = start.y;
    const rz = start.z + dz * i;

    // Ensure solid foundation below track
    const under = bot.blockAt(new Vec3(rx, ry - 1, rz));
    if (under && isPassable(under)) {
      await placeAtFn(bot, ["cobblestone", "stone_bricks", "spruce_planks", "oak_planks"], rx, ry - 1, rz);
    }
    // Clear 2-high headroom along track
    for (const cy of [ry, ry + 1]) {
      const obs = bot.blockAt(new Vec3(rx, cy, rz));
      if (obs && !isPassable(obs) && obs.name !== "rail" && obs.name !== "powered_rail") {
        try { await bot.dig(obs); } catch { /* skip */ }
      }
    }

    const usePowered = (i % 5 === 1) && countInv(bot, "powered_rail") > 0;
    const railItem = usePowered ? ["powered_rail", "rail"] : ["rail"];
    const ok = await placeAtFn(bot, railItem, rx, ry, rz);
    if (ok) {
      railsPlaced++;
      if (!firstRailPos) firstRailPos = new Vec3(rx, ry, rz);
      // Place redstone torch beside powered rail to power it!
      if (usePowered && countInv(bot, "redstone_torch") > 0) {
        const sideX = rx - dz;
        const sideZ = rz + dx;
        await placeAtFn(bot, ["redstone_torch"], sideX, ry, sideZ);
      }
    }
  }

  // Place Minecart on the first rail!
  let cartPlaced = false;
  const cartItem = bot.inventory.items().find((i) => i.name === "minecart");
  if (firstRailPos && cartItem) {
    const railBlock = bot.blockAt(firstRailPos);
    if (railBlock) {
      try {
        if (bot.entity.position.distanceTo(firstRailPos) > 4.0 && bot.pathfinder?.goto) {
          await bot.pathfinder.goto(new goals.GoalNear(firstRailPos.x, firstRailPos.y, firstRailPos.z, 2));
        }
        await bot.equip(cartItem, "hand");
        await bot.placeBlock(railBlock, new Vec3(0, 1, 0));
        cartPlaced = true;
      } catch {
        // Fallback: activateBlock on rail
        try { await bot.activateBlock(railBlock); cartPlaced = true; } catch { /* ignore */ }
      }
    }
  }

  say(
    railsPlaced
      ? `Lorenbahn fertig! ${railsPlaced} Schienen${cartPlaced ? " + Minecart aufgesetzt — einsteigen!" : " verlegt!"}`
      : "Hier war leider kein guter Platz für Schienen.",
    true
  );
  return { railsPlaced, cartPlaced };
}

/**
 * Builds a sturdy 3-wide bridge with side railings and lanterns across water or ravines!
 */
export async function buildBridge(bot, say, signal, placeAtFn, opts = {}) {
  const { allowCheat = true, length = 12 } = opts;

  const deckMat = ["spruce_planks", "oak_planks", "stone_bricks", "cobblestone"];
  const railMat = ["spruce_fence", "oak_fence", "cobblestone_wall"];

  if (allowCheat) {
    const totalDeck = deckMat.reduce((s, n) => s + countInv(bot, n), 0);
    if (totalDeck < length * 3) await cheatGive(bot, "spruce_planks", 64);
    if (countInv(bot, "spruce_fence") < length * 2) await cheatGive(bot, "spruce_fence", 32);
    if (countInv(bot, "lantern") < 6) await cheatGive(bot, "lantern", 8);
  }

  if (deckMat.reduce((s, n) => s + countInv(bot, n), 0) < 12) {
    say("Für eine Brücke brauch ich mindestens 12 Holzbretter oder Stein!", true);
    return { placed: 0, reason: "no_material" };
  }

  const start = bot.entity.position.floored();
  const yaw = bot.entity.yaw ?? 0;
  const fx = -Math.sin(yaw);
  const fz = Math.cos(yaw);
  const [dx, dz] = Math.abs(fx) >= Math.abs(fz) ? [fx >= 0 ? 1 : -1, 0] : [0, fz >= 0 ? 1 : -1];
  const [px, pz] = [-dz, dx]; // perpendicular side vector

  say(`Ich baue eine stabile ${length}-Blöcke-Brücke mit Geländer und Laternen!`, true);

  let placed = 0;
  for (let i = 1; i <= length && signal(); i++) {
    const cx = start.x + dx * i;
    const cy = start.y - 1; // deck flush with feet!
    const cz = start.z + dz * i;

    // 3-wide deck: center (0), left (-1), right (+1)
    for (const side of [0, -1, 1]) {
      const bx = cx + px * side;
      const bz = cz + pz * side;
      if (await placeAtFn(bot, deckMat, bx, cy, bz)) placed++;
    }
    // Side railings on left & right edges at feet level (cy + 1)
    for (const side of [-1, 1]) {
      const rx = cx + px * side;
      const rz = cz + pz * side;
      if (await placeAtFn(bot, railMat, rx, cy + 1, rz)) placed++;
      // Lanterns on railings every 4 blocks!
      if (i % 4 === 0) {
        if (await placeAtFn(bot, ["lantern", "torch"], rx, cy + 2, rz)) placed++;
      }
    }
    // Step forward along the newly built bridge center so we stay in reach!
    if (i % 2 === 0 && bot.pathfinder?.goto) {
      try { await bot.pathfinder.goto(new goals.GoalBlock(cx, start.y, cz)); } catch { /* ok */ }
    }
  }

  say(
    placed
      ? `Brücke steht! ${placed} Blöcke mit Geländer & Laternen — sicher rüberlaufen!`
      : "Hier konnte ich keine Brücke setzen.",
    true
  );
  return { placed, length };
}
