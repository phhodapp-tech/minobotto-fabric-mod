/**
 * What MinoBotto remembers and how he keeps himself alive:
 * memory, armor equipping (incl. 1.21.11 Copper), smart crafting (+ optional cheats),
 * reliable 3-tall staircase digging, scouting, hunting.
 */
import fs from "node:fs";
import path from "node:path";
import { Vec3 } from "vec3";
import pathfinderPkg from "mineflayer-pathfinder";
export { stowExcess } from "./inventory.mjs";
import { stowExcess, fitsPlainGrant } from "./inventory.mjs";
import { germanName } from "./chat.mjs";

import { SafeMovements as Movements } from "./navigation.mjs";
const { goals } = pathfinderPkg;

const HOME = process.env.HERMES_HOME || path.join(process.env.HOME, ".hermes/profiles/minobotto");
const FILE = path.join(HOME, "minecraft", "memory.json");

const EMPTY = {
  spawn: null,
  home: null,
  project: null,
  bed: null,
  chest: null,
  village: null,
  ore: null,
  resources: {},
  friends: [],
  dangers: [],
};

export function loadMemory() {
  try {
    const parsed = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return {
      ...EMPTY,
      ...parsed,
      resources: parsed.resources && typeof parsed.resources === "object" ? parsed.resources : {},
      friends: Array.isArray(parsed.friends) ? parsed.friends : [],
      dangers: Array.isArray(parsed.dangers) ? parsed.dangers : [],
    };
  } catch {
    return { ...EMPTY, resources: {}, friends: [], dangers: [] };
  }
}

export function saveMemory(mem) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(mem, null, 2));
  fs.renameSync(tmp, FILE);
}

export function remember(mem, key, value) {
  mem[key] = value;
  saveMemory(mem);
  return mem;
}

export function rememberFriend(mem, username) {
  if (!username) return mem;
  if (!Array.isArray(mem.friends)) mem.friends = [];
  if (!mem.friends.includes(username)) {
    mem.friends.push(username);
    saveMemory(mem);
  }
  return mem;
}

export function noteDanger(mem, kind, pos) {
  mem.dangers = [{ kind, pos, t: Date.now() }, ...(mem.dangers || [])].slice(0, 8);
  saveMemory(mem);
}

export function whereText(mem) {
  const bits = [];
  if (mem.home) bits.push(`Haus bei ${mem.home.x} ${mem.home.y} ${mem.home.z}`);
  else bits.push("noch kein eigenes Haus");
  if (mem.bed) bits.push(`Bett bei ${mem.bed.x} ${mem.bed.y} ${mem.bed.z}`);
  else bits.push("noch kein Bett");
  if (mem.chest) bits.push(`Truhe bei ${mem.chest.x} ${mem.chest.y} ${mem.chest.z}`);
  if (mem.village) bits.push(`Dorf bei ${mem.village.x} ${mem.village.z}`);
  if (mem.ore) bits.push(`Erz bei ${mem.ore.x} ${mem.ore.y} ${mem.ore.z}`);
  if (mem.spawn) bits.push(`Start bei ${mem.spawn.x} ${mem.spawn.y} ${mem.spawn.z}`);
  return bits.join(". ") + ".";
}

export const KNOWLEDGE = {
  fenster: "Ein Fenster ist Glas. Sand im Ofen schmelzen gibt Glas, daraus mache ich Glasscheiben!",
  rohstoffe: "Holz gibt's von Bäumen, Stein und Erz unter der Erde, und Essen von Tieren oder Feldern.",
  gefahr: "Creeper sprengen, Skelette schießen. Lava und tiefe Löcher sind gefährlich — nachts helfen Fackeln!",
  dorf: "Ein Dorf hat Laternen, Felder, Betten und Bewohner zum Handeln. Nachts kommen dort Monster.",
  waffen: "Axt, Spitzhacke, Schwert aus Holz, Stein, Kupfer oder Eisen. Bogen aus Stöcken + Fäden!",
};

const WOOD = ["oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "pale_oak"];

export const PICK_ORDER = [
  "netherite_pickaxe", "diamond_pickaxe", "iron_pickaxe", "copper_pickaxe",
  "stone_pickaxe", "golden_pickaxe", "wooden_pickaxe",
];
export const SHOVEL_ORDER = [
  "netherite_shovel", "diamond_shovel", "iron_shovel", "copper_shovel",
  "stone_shovel", "golden_shovel", "wooden_shovel",
];
export const AXE_ORDER = [
  "netherite_axe", "diamond_axe", "iron_axe", "copper_axe",
  "stone_axe", "golden_axe", "wooden_axe",
];
export const SWORD_ORDER = [
  "netherite_sword", "diamond_sword", "iron_sword", "copper_sword",
  "stone_sword", "golden_sword", "wooden_sword",
];

export const ARMOR_SLOTS = {
  head: [
    "netherite_helmet", "diamond_helmet", "iron_helmet", "copper_helmet",
    "chainmail_helmet", "golden_helmet", "turtle_helmet", "leather_helmet",
  ],
  torso: [
    "netherite_chestplate", "diamond_chestplate", "iron_chestplate", "copper_chestplate",
    "chainmail_chestplate", "golden_chestplate", "leather_chestplate",
  ],
  legs: [
    "netherite_leggings", "diamond_leggings", "iron_leggings", "copper_leggings",
    "chainmail_leggings", "golden_leggings", "leather_leggings",
  ],
  feet: [
    "netherite_boots", "diamond_boots", "iron_boots", "copper_boots",
    "chainmail_boots", "golden_boots", "leather_boots",
  ],
  "off-hand": ["shield"],
};

const SHOVEL_BLOCKS = new Set([
  "dirt", "grass_block", "coarse_dirt", "rooted_dirt", "podzol", "mycelium",
  "sand", "red_sand", "gravel", "clay", "snow", "snow_block", "mud", "soul_sand", "soul_soil",
]);

const PASSABLE_BLOCKS = new Set([
  "air", "cave_air", "void_air", "short_grass", "tall_grass", "grass", "fern", "large_fern",
  "dandelion", "poppy", "blue_orchid", "allium", "azure_bluet", "red_tulip", "orange_tulip",
  "white_tulip", "pink_tulip", "oxeye_daisy", "cornflower", "lily_of_the_valley", "pink_petals",
  "wildflowers", "leaf_litter", "bush", "dead_bush", "snow", "torch", "wall_torch", "vine",
]);

const LIQUID_BLOCKS = new Set(["water", "flowing_water", "lava", "flowing_lava"]);
const FALLING_BLOCKS = new Set(["sand", "red_sand", "gravel"]);
const PLAYER_STRUCTURE_MARKERS = [
  "_planks", "_door", "_bed", "_stairs", "_slab", "_fence", "_wool", "_concrete",
  "chest", "barrel", "furnace", "blast_furnace", "smoker", "crafting_table", "glass", "glass_pane",
];

function isPlayerStructure(name) {
  if (!name) return false;
  return PLAYER_STRUCTURE_MARKERS.some((m) => (m.startsWith("_") ? name.endsWith(m) : name === m));
}

function isPassable(block) {
  if (!block) return false;
  return PASSABLE_BLOCKS.has(block.name) || block.boundingBox === "empty";
}

function isLava(block) {
  return Boolean(block && block.name.includes("lava"));
}

function isLiquid(block) {
  return Boolean(block && (LIQUID_BLOCKS.has(block.name) || block.name.includes("lava") || block.name.includes("water")));
}

function itemId(bot, name) {
  return bot.registry?.itemsByName?.[name]?.id;
}

function findBest(bot, order) {
  const items = bot.inventory.items();
  for (const name of order) {
    const found = items.find((it) => it.name === name);
    if (found) return found;
  }
  return null;
}

async function equipBest(bot, order) {
  const item = findBest(bot, order);
  if (!item) return null;
  try {
    await bot.equip(item, "hand");
    return item.name;
  } catch {
    return null;
  }
}

export async function equipBestToolFor(bot, block) {
  if (!block) return null;
  const n = block.name || "";
  if (SHOVEL_BLOCKS.has(n)) {
    const sh = await equipBest(bot, SHOVEL_ORDER);
    if (sh) return sh;
  }
  if (n.endsWith("_log") || n.endsWith("_planks") || n.endsWith("_stem")) {
    const ax = await equipBest(bot, AXE_ORDER);
    if (ax) return ax;
  }
  return await equipBest(bot, PICK_ORDER);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function has(bot, name) {
  return bot.inventory.items().some((it) => it.name === name);
}

function count(bot, pred) {
  return bot.inventory.items().filter(pred).reduce((n, it) => n + it.count, 0);
}

/**
 * Cheat helper (explicitly authorized by Product Owner!).
 * Uses `/give <bot> minecraft:<item> <amount>` and verifies the item arrived.
 */
export async function cheatGive(bot, itemName, amount = 1) {
  if (!bot || typeof bot.chat !== "function" || !/^[a-z0-9_]+$/.test(itemName) || typeof itemName !== 'string' ||
      !Number.isSafeInteger(amount) || amount < 1 || amount > 64) return false;
  if (!fitsPlainGrant(bot, itemName, amount)) return false;
  const before = count(bot, (it) => it.name === itemName);
  try {
    bot.chat(`/give ${bot.username} minecraft:${itemName} ${amount}`);
  } catch {
    return false;
  }
  const deadline = Date.now() + 1200;
  while (Date.now() < deadline) {
    if (count(bot, (it) => it.name === itemName) >= before + amount) return true;
    await sleep(120);
  }
  return count(bot, (it) => it.name === itemName) >= before + amount;
}

/**
 * Equips the best armor pieces from inventory into head/torso/legs/feet + shield into off-hand!
 * Never downgrades already-worn armor.
 */
export async function equipArmor(bot, say, opts = {}) {
  const { silent = false, allowCheat = false, wantSlot = null } = opts;

  const slotIndex = (dest) => {
    if (typeof bot.getEquipmentDestSlot === "function") {
      try { return bot.getEquipmentDestSlot(dest); } catch { /* fallback */ }
    }
    return { head: 5, torso: 6, legs: 7, feet: 8, "off-hand": 45 }[dest];
  };

  // If explicitly asked, first scoop up any nearby dropped items (e.g. a kid threw a helmet on the ground!)
  if (!silent && bot.entities && bot.pathfinder?.goto) {
    const nearbyDrops = Object.values(bot.entities)
      .filter((e) => (e.name === "item" || e.displayName === "Item") && e.position && bot.entity.position.distanceTo(e.position) <= 8)
      .sort((a, b) => bot.entity.position.distanceTo(a.position) - bot.entity.position.distanceTo(b.position))
      .slice(0, 3);
    for (const drop of nearbyDrops) {
      if (!drop.isValid) continue;
      try {
        await bot.pathfinder.goto(new goals.GoalNear(drop.position.x, drop.position.y, drop.position.z, 0.7));
        await sleep(180);
      } catch { /* ignore */ }
    }
  }

  const equipped = [];
  const slotsToCheck = wantSlot ? [wantSlot] : Object.keys(ARMOR_SLOTS);

  for (const dest of slotsToCheck) {
    const order = ARMOR_SLOTS[dest];
    if (!order) continue;
    const idx = slotIndex(dest);
    const current = bot.inventory?.slots?.[idx] || null;
    const currentRank = current ? order.indexOf(current.name) : -1;

    const bestInInv = findBest(bot, order);
    if (!bestInInv) continue;
    const bestRank = order.indexOf(bestInInv.name);
    if (currentRank !== -1 && bestRank >= currentRank) continue;

    try {
      await bot.equip(bestInInv, dest);
      equipped.push(germanName(bestInInv.name));
    } catch { /* slot busy */ }
  }

  if (!silent && !equipped.length) {
    const alreadyWorn = slotsToCheck
      .map((dest) => {
        const it = bot.inventory?.slots?.[slotIndex(dest)];
        return it && ARMOR_SLOTS[dest]?.includes(it.name) ? it : null;
      })
      .filter(Boolean);

    if (alreadyWorn.length) {
      say(`Ich trage schon meine beste Rüstung (${alreadyWorn.map((it) => germanName(it.name)).join(", ")})!`, true);
      return { equipped: [], alreadyWorn: alreadyWorn.map((it) => it.name) };
    }

    const craftKind = wantSlot === "head"
      ? "helm"
      : wantSlot === "torso"
        ? "brustpanzer"
        : wantSlot === "legs"
          ? "hose"
          : wantSlot === "feet"
            ? "stiefel"
            : "ruestung";
    const crafted = await craftSmart(bot, say, craftKind, { allowCheat, silent: true });
    if (crafted.made?.length) {
      const second = await equipArmor(bot, say, { silent: true, wantSlot });
      const finalList = second.equipped.length ? second.equipped : crafted.made;
      say(`Angezogen: ${finalList.join(", ")}! Jetzt bin ich bestens geschützt!`, true);
      return { equipped: finalList, crafted: crafted.made };
    }

    say("Ich hab gerade keine Rüstung im Rucksack! Wirf mir welche hin oder gib mir Eisen, Kupfer oder Leder.", true);
    return { equipped: [] };
  }

  if (!silent && equipped.length) {
    say(`Angezogen: ${equipped.join(", ")}! Sieht stark aus, oder?`, true);
  }
  return { equipped };
}

async function ensureCraftingTable(bot) {
  const existing = bot.findBlock({ matching: (b) => b && b.name === "crafting_table", maxDistance: 16 });
  if (existing) {
    if (bot.entity.position.distanceTo(existing.position) > 2.8 && bot.pathfinder?.goto) {
      try {
        await bot.pathfinder.goto(new goals.GoalNear(existing.position.x, existing.position.y, existing.position.z, 2));
      } catch { /* try anyway */ }
    }
    if (typeof bot.lookAt === "function") {
      try { await bot.lookAt(existing.position.offset(0.5, 0.5, 0.5), true); } catch { /* ignore */ }
    }
    return existing;
  }
  if (!has(bot, "crafting_table")) {
    await craftOne(bot, "crafting_table", 1, null);
  }
  const tableItem = bot.inventory.items().find((it) => it.name === "crafting_table");
  if (!tableItem) return null;
  const pos = bot.entity.position.floored();
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
    const spot = bot.blockAt(pos.offset(dx, 0, dz));
    const below = bot.blockAt(pos.offset(dx, -1, dz));
    if (spot && isPassable(spot) && below && !isPassable(below) && !isLiquid(below)) {
      try {
        await bot.equip(tableItem, "hand");
        await bot.placeBlock(below, new Vec3(0, 1, 0));
        await sleep(200); // Give server a tick to register the newly placed crafting table!
        const placed = bot.blockAt(pos.offset(dx, 0, dz));
        if (placed && placed.name === "crafting_table") return placed;
      } catch {
        continue;
      }
    }
  }
  return null;
}

async function craftVerified(bot,name,recipe,times,table) {
  const before = count(bot,it => it.name===name);
  await bot.craft(recipe,times,table);
  const expected = before + times * (recipe.result?.count ?? 1);
  return count(bot,it => it.name===name) >= expected;
}

async function craftOne(bot, name, times = 1, tableOverride = undefined) {
  const id = itemId(bot, name);
  if (!id) return false;
  const table = tableOverride !== undefined
    ? tableOverride
    : bot.findBlock({ matching: (b) => b && b.name === "crafting_table", maxDistance: 5 });
  let list = bot.recipesFor(id, null, 1, table || null) || [];
  if (!list.length && table) list = bot.recipesFor(id, null, 1, null) || [];
  if (!list.length) return false;

  for (const recipe of list) {
    const useTable = recipe.requiresTable ? table : null;
    if (recipe.requiresTable && !useTable) continue;
    try {
      return await craftVerified(bot,name,recipe,times,useTable);
    } catch {
      // Retry once after stepping closer & looking straight at the crafting table!
      if (useTable && bot.pathfinder?.goto) {
        try {
          await bot.pathfinder.goto(new goals.GoalNear(useTable.position.x, useTable.position.y, useTable.position.z, 1.5));
          if (typeof bot.lookAt === "function") await bot.lookAt(useTable.position.offset(0.5, 0.5, 0.5), true);
          await sleep(150);
          return await craftVerified(bot,name,recipe,times,useTable);
        } catch { /* try next recipe */ }
      }
    }
  }
  return false;
}

async function prepareWoodIntermediates(bot, minPlanks = 8, minSticks = 4) {
  if (count(bot, (it) => it.name.endsWith("_planks")) < minPlanks) {
    for (const item of bot.inventory.items()) {
      if (!item.name.endsWith("_log") && !item.name.endsWith("_stem")) continue;
      const wood = item.name.replace(/_log$|_stem$/, "");
      const plankName = `${wood}_planks`;
      const needLogs = Math.min(item.count, Math.ceil((minPlanks - count(bot, (it) => it.name.endsWith("_planks"))) / 4));
      if (needLogs > 0) await craftOne(bot, plankName, needLogs, null);
      if (count(bot, (it) => it.name.endsWith("_planks")) >= minPlanks) break;
    }
  }
  if (count(bot, (it) => it.name === "stick") < minSticks) {
    await craftOne(bot, "stick", 1, null);
  }
}

/**
 * Smart crafting engine:
 * - Crafts intermediate planks & sticks automatically
 * - Walks to or places a crafting table automatically
 * - Supports ALL tools & armor tiers including Minecraft 1.21.11 Copper!
 * - Auto-equips crafted armor & tools
 * - Uses cheatGive fallback when allowCheat=true and ingredients are missing!
 */
export async function craftSmart(bot, say, kind, opts = {}) {
  const { allowCheat = false, silent = false } = opts;
  const norm = String(kind || "basics").toLowerCase();

  const log = bot.inventory.items().find((it) => it.name.endsWith("_log") || it.name.endsWith("_stem"));
  const plank = bot.inventory.items().find((it) => it.name.endsWith("_planks"));
  const woodPrefix = log
    ? log.name.replace(/_log$|_stem$/, "")
    : plank
      ? plank.name.replace(/_planks$/, "")
      : "oak";
  const safeWood = WOOD.includes(woodPrefix) ? woodPrefix : "oak";

  const candidateMap = {
    schwert: ["diamond_sword", "iron_sword", "copper_sword", "stone_sword", "golden_sword", "wooden_sword"],
    spitzhacke: ["diamond_pickaxe", "iron_pickaxe", "copper_pickaxe", "stone_pickaxe", "golden_pickaxe", "wooden_pickaxe"],
    axt: ["diamond_axe", "iron_axe", "copper_axe", "stone_axe", "golden_axe", "wooden_axe"],
    schaufel: ["diamond_shovel", "iron_shovel", "copper_shovel", "stone_shovel", "golden_shovel", "wooden_shovel"],
    hacke: ["diamond_hoe", "iron_hoe", "copper_hoe", "stone_hoe", "golden_hoe", "wooden_hoe"],
    helm: ["diamond_helmet", "iron_helmet", "copper_helmet", "golden_helmet", "leather_helmet"],
    brustpanzer: ["diamond_chestplate", "iron_chestplate", "copper_chestplate", "golden_chestplate", "leather_chestplate"],
    hose: ["diamond_leggings", "iron_leggings", "copper_leggings", "golden_leggings", "leather_leggings"],
    stiefel: ["diamond_boots", "iron_boots", "copper_boots", "golden_boots", "leather_boots"],
    schild: ["shield"],
    bogen: ["bow"],
    pfeile: ["arrow"],
    fackeln: ["torch"],
    ofen: ["furnace"],
    kiste: ["chest"],
    tuer: [`${safeWood}_door`, "oak_door", "spruce_door", "birch_door"],
    bett: ["white_bed", "red_bed", "blue_bed", "green_bed"],
    brot: ["bread"],
    werkbank: ["crafting_table"],
    bretter: [`${safeWood}_planks`, "oak_planks"],
    stock: ["stick"],
    tnt: ["tnt"],
    feuerzeug: ["flint_and_steel"],
  };

  const cheatDefaults = {
    schwert: ["iron_sword", 1],
    spitzhacke: ["iron_pickaxe", 1],
    axt: ["iron_axe", 1],
    schaufel: ["iron_shovel", 1],
    hacke: ["iron_hoe", 1],
    helm: ["iron_helmet", 1],
    brustpanzer: ["iron_chestplate", 1],
    hose: ["iron_leggings", 1],
    stiefel: ["iron_boots", 1],
    schild: ["shield", 1],
    bogen: ["bow", 1],
    pfeile: ["arrow", 16],
    fackeln: ["torch", 16],
    ofen: ["furnace", 1],
    kiste: ["chest", 1],
    tuer: ["oak_door", 1],
    bett: ["red_bed", 1],
    brot: ["bread", 4],
    werkbank: ["crafting_table", 1],
    bretter: ["oak_planks", 16],
    stock: ["stick", 8],
    tnt: ["tnt", 4],
    feuerzeug: ["flint_and_steel", 1],
  };

  await prepareWoodIntermediates(bot, 8, 4);
  const table = await ensureCraftingTable(bot);

  if (norm === "ruestung" || norm === "armor") {
    const made = [];
    for (const part of ["helm", "brustpanzer", "hose", "stiefel"]) {
      let craftedPart = false;
      for (const itemName of candidateMap[part]) {
        if (await craftOne(bot, itemName, 1, table)) {
          made.push(germanName(itemName));
          craftedPart = true;
          break;
        }
      }
      if (!craftedPart && allowCheat) {
        const [cheatItem, cnt] = cheatDefaults[part];
        if (await cheatGive(bot, cheatItem, cnt)) {
          made.push(germanName(cheatItem));
        }
      }
    }
    if (made.length) {
      await equipArmor(bot, say, { silent: true });
      if (!silent) say(`Fertig und angezogen: ${made.join(", ")}!`, true);
      return { made };
    }
    if (!silent) say("Für Rüstung brauch ich Eisen, Kupfer, Diamanten oder Leder!", true);
    return { made: [] };
  }

  const candidates = candidateMap[norm];
  if (!candidates) {
    return await kitUp(bot, say, silent);
  }

  const made = [];
  for (const name of candidates) {
    const times = norm === "fackeln" ? 4 : norm === "pfeile" ? 4 : 1;
    if (await craftOne(bot, name, times, table)) {
      made.push(germanName(name));
      if (/(helmet|chestplate|leggings|boots|shield)$/.test(name)) {
        await equipArmor(bot, say, { silent: true });
      } else if (/(sword|pickaxe|axe|shovel)$/.test(name)) {
        const it = bot.inventory.items().find((x) => x.name === name);
        if (it) { try { await bot.equip(it, "hand"); } catch { /* ignore */ } }
      }
      break;
    }
  }

  if (made.length) {
    if (!silent) say(`${made.join(", ")} gecraftet!`, true);
    return { made };
  }

  if (allowCheat && cheatDefaults[norm]) {
    const [cheatItem, cnt] = cheatDefaults[norm];
    const ok = await cheatGive(bot, cheatItem, cnt);
    if (ok) {
      if (/(helmet|chestplate|leggings|boots|shield)$/.test(cheatItem)) {
        await equipArmor(bot, say, { silent: true });
      }
      if (!silent) say(`Material fehlte — hab mir per Cheat ${cnt}x ${germanName(cheatItem)} geholt!`, true);
      return { made: [germanName(cheatItem)], cheated: true };
    }
  }

  if (!silent) {
    const hint = {
      bogen: "Für einen Bogen brauch ich 3 Stöcke und 3 Fäden!",
      pfeile: "Für Pfeile brauch ich Feuerstein, Stock und Feder!",
      schild: "Für ein Schild brauch ich 1 Eisenbarren und 6 Bretter!",
      tnt: "Für TNT brauch ich 5 Schwarzpulver und 4 Sand!",
      feuerzeug: "Für ein Feuerzeug brauch ich 1 Eisenbarren und 1 Feuerstein!",
    }[norm];
    say(hint || `Für ${norm} fehlt mir leider noch Material im Rucksack.`, true);
  }
  return { made: [] };
}

export async function kitUp(bot, say, silent = false) {
  await prepareWoodIntermediates(bot, 8, 4);
  const table = await ensureCraftingTable(bot);
  const made = [];
  const slots = [
    { suffix: "_pickaxe", choices: ["diamond_pickaxe", "iron_pickaxe", "copper_pickaxe", "stone_pickaxe", "wooden_pickaxe"] },
    { suffix: "_axe", choices: ["diamond_axe", "iron_axe", "copper_axe", "stone_axe", "wooden_axe"] },
    { suffix: "_shovel", choices: ["diamond_shovel", "iron_shovel", "copper_shovel", "stone_shovel", "wooden_shovel"] },
    { suffix: "_sword", choices: ["diamond_sword", "iron_sword", "copper_sword", "stone_sword", "wooden_sword"] },
  ];
  for (const slot of slots) {
    if (bot.inventory.items().some((it) => it.name.endsWith(slot.suffix))) continue;
    for (const candidate of slot.choices) {
      if (await craftOne(bot, candidate, 1, table)) {
        made.push(germanName(candidate));
        break;
      }
    }
  }
  if (!silent) {
    say(
      made.length
        ? `Gebaut: ${made.join(", ")}!`
        : table
          ? "Für neue Werkzeuge fehlt mir noch Holz, Stein, Kupfer oder Eisen."
          : "Für Werkzeuge brauch ich erst Holz für eine Werkbank.",
      true
    );
  }
  return { made };
}

export async function craftGear(bot, say, kind, opts = {}) {
  return craftSmart(bot, say, kind, opts);
}

export function chooseDigDirection(bot) {
  const feet = bot.entity.position.floored();
  const yaw = bot.entity.yaw ?? 0;
  const fx = -Math.sin(yaw);
  const fz = Math.cos(yaw);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  let best = null;
  let bestScore = -Infinity;

  for (const [dx, dz] of dirs) {
    let score = dx * fx + dz * fz;
    let blocked = false;
    for (let dist = 1; dist <= 3; dist++) {
      for (let dy = -2; dy <= 2; dy++) {
        const b = bot.blockAt(feet.offset(dx * dist, dy, dz * dist));
        if (!b) continue;
        if (isLava(b)) { blocked = true; break; }
        if (isLiquid(b) && dist <= 2) score -= 20;
        if (isPlayerStructure(b.name)) { blocked = true; break; }
      }
      if (blocked) break;
    }
    if (blocked) continue;
    const stepFloor = bot.blockAt(feet.offset(dx, -2, dz));
    if (stepFloor && !isPassable(stepFloor) && !isLiquid(stepFloor)) score += 3;
    if (score > bestScore) { bestScore = score; best = [dx, dz]; }
  }
  return best || [1, 0];
}

async function stepInto(bot, targetPos, signal) {
  const center = new Vec3(targetPos.x + 0.5, targetPos.y, targetPos.z + 0.5);
  try { bot.pathfinder?.setGoal?.(null); } catch { /* ignore */ }

  if (typeof bot.setControlState === "function") {
    try {
      if (typeof bot.lookAt === "function") await bot.lookAt(center.offset(0, 0.5, 0), true);
      bot.setControlState("forward", true);
      const deadline = Date.now() + 1800;
      while (Date.now() < deadline && signal()) {
        const p = bot.entity.position;
        if (Math.hypot(p.x - center.x, p.z - center.z) < 0.45 && Math.abs(p.y - targetPos.y) < 0.7) {
          bot.clearControlStates();
          return true;
        }
        await sleep(75);
      }
      bot.clearControlStates();
    } catch {
      try { bot.clearControlStates(); } catch { /* ignore */ }
    }
  }

  const pNow = bot.entity.position;
  if (Math.hypot(pNow.x - center.x, pNow.z - center.z) < 0.65 && Math.abs(pNow.y - targetPos.y) < 0.85) {
    return true;
  }

  if (bot.pathfinder?.goto) {
    try {
      const prevMovements = bot.pathfinder.movements;
      if (Movements && bot.registry) {
        const safeMove = new Movements(bot);
        safeMove.canDig = false;
        safeMove.canOpenDoors = true;
        safeMove.allowSprinting = false;
        bot.pathfinder.setMovements(safeMove);
      }
      await bot.pathfinder.goto(new goals.GoalBlock(targetPos.x, targetPos.y, targetPos.z));
      if (prevMovements) bot.pathfinder.setMovements(prevMovements);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

async function safeDigBlock(bot, pos, signal) {
  for (let tries = 0; tries < 5 && signal(); tries++) {
    const block = bot.blockAt(pos);
    if (!block || isPassable(block)) return { ok: true, dug: tries > 0 };
    if (block.name === "bedrock") return { ok: false, reason: "bedrock" };
    if (isLava(block)) return { ok: false, reason: "lava" };
    if (isLiquid(block)) return { ok: false, reason: "water" };
    if (isPlayerStructure(block.name)) return { ok: false, reason: "structure" };

    const needsPick = !SHOVEL_BLOCKS.has(block.name) && !block.name.endsWith("_log");
    await equipBestToolFor(bot, block);
    if (needsPick && !findBest(bot, PICK_ORDER)) {
      return { ok: false, reason: "no_pickaxe" };
    }

    try {
      bot.pathfinder?.setGoal?.(null);
      await bot.dig(block);
    } catch (err) {
      return { ok: false, reason: String(err?.message || "dig_failed") };
    }

    const above = bot.blockAt(pos.offset(0, 1, 0));
    if (above && FALLING_BLOCKS.has(above.name)) {
      await sleep(250);
      continue;
    }
    return { ok: true, dug: true };
  }
  return { ok: true, dug: true };
}

function checkColumnHazards(bot, nx, fy, nz, dx, dz) {
  const ceiling = bot.blockAt(new Vec3(nx, fy + 2, nz));
  if (isLava(ceiling)) return "lava_above";
  if (isLiquid(ceiling)) return "water_above";

  const sides = [[-dz, dx], [dz, -dx], [dx, dz]];
  for (const y of [fy + 1, fy, fy - 1]) {
    const target = bot.blockAt(new Vec3(nx, y, nz));
    if (isLava(target)) return "lava";
    if (isLiquid(target)) return "water";
    if (target && isPlayerStructure(target.name)) return "structure";
    for (const [sx, sz] of sides) {
      const side = bot.blockAt(new Vec3(nx + sx, y, nz + sz));
      if (isLava(side)) return "lava_side";
    }
  }

  const floor = bot.blockAt(new Vec3(nx, fy - 2, nz));
  if (isLava(floor)) return "lava_below";
  if (!floor || isPassable(floor) || isLiquid(floor)) {
    const belowFloor = bot.blockAt(new Vec3(nx, fy - 3, nz));
    if (!belowFloor || isPassable(belowFloor) || isLiquid(belowFloor)) {
      return "deep_drop";
    }
  }
  return null;
}

export async function digDown(bot, say, signal, opts = {}) {
  const deep = opts.mode === "deep";
  if (!findBest(bot, PICK_ORDER)) {
    await kitUp(bot, say, true);
  }
  if (!findBest(bot, PICK_ORDER) && opts.allowCheat) {
    await cheatGive(bot, "iron_pickaxe", 1);
  }
  if (!findBest(bot, PICK_ORDER)) {
    say("Ohne Spitzhacke kann ich nicht tief graben. Gib mir eine Spitzhacke oder Holz!", true);
    return { dug: 0, ore: null, reason: "no_pickaxe" };
  }

  const maxSteps = opts.maxSteps ?? (deep ? 140 : 20);
  const targetY = opts.targetY ?? (deep ? -63 : 12);
  const [dx, dz] = opts.direction || chooseDigDirection(bot);

  say(
    deep
      ? "Los geht's! Ich grabe eine Treppe bis ganz runter zum Bedrock. Sag Stopp wenn's reicht!"
      : "Ich grabe eine sichere Treppe runter und suche nach Erz!",
    true
  );

  let steps = 0;
  let blocksDug = 0;
  let stopReason = "done";
  let lastOre = null;
  const start = bot.entity.position.floored();

  for (let step = 0; step < maxSteps && signal(); step++) {
    const feet = bot.entity.position.floored();
    if (feet.y <= targetY) {
      stopReason = deep ? "bedrock_level" : "target_depth";
      break;
    }

    const nx = feet.x + dx;
    const nz = feet.z + dz;

    const lowBlock = bot.blockAt(new Vec3(nx, feet.y - 1, nz));
    if (lowBlock?.name === "bedrock") {
      stopReason = "bedrock";
      break;
    }

    const hazard = checkColumnHazards(bot, nx, feet.y, nz, dx, dz);
    if (hazard === "deep_drop") {
      const fill = bot.inventory.items().find((it) => ["cobblestone", "cobbled_deepslate", "dirt"].includes(it.name));
      const support = bot.blockAt(new Vec3(feet.x, feet.y - 2, feet.z));
      let bridged = false;
      if (fill && support && !isPassable(support)) {
        const rTop = await safeDigBlock(bot, new Vec3(nx, feet.y + 1, nz), signal);
        const rMid = await safeDigBlock(bot, new Vec3(nx, feet.y, nz), signal);
        const rLow = await safeDigBlock(bot, new Vec3(nx, feet.y - 1, nz), signal);
        if (rTop.ok && rMid.ok && rLow.ok) {
          try {
            await bot.equip(fill, "hand");
            await bot.placeBlock(support, new Vec3(dx, 0, dz));
            bridged = true;
          } catch { bridged = false; }
        }
      }
      if (!bridged) {
        stopReason = "cave_drop";
        say("Hier drunter ist eine tiefe Höhle! Ich stoppe lieber sicher oben.", true);
        break;
      }
    } else if (hazard) {
      stopReason = hazard;
      if (hazard.startsWith("lava")) say("Vorsicht, Lava! Ich grabe hier nicht weiter.", true);
      else if (hazard.startsWith("water")) say("Hier kommt Wasser! Ich stoppe den Schacht lieber.", true);
      else if (hazard === "structure") say("Hier ist ein Bauwerk im Weg — das fasse ich nicht an!", true);
      break;
    }

    const positions = [
      new Vec3(nx, feet.y + 1, nz),
      new Vec3(nx, feet.y, nz),
      new Vec3(nx, feet.y - 1, nz),
    ];

    let stepFailed = false;
    for (const p of positions) {
      if (!signal()) { stopReason = "stopped"; stepFailed = true; break; }
      const res = await safeDigBlock(bot, p, signal);
      if (!res.ok) {
        stopReason = res.reason;
        if (res.reason === "no_pickaxe") {
          await kitUp(bot, say, true);
          if (!findBest(bot, PICK_ORDER) && opts.allowCheat) {
            await cheatGive(bot, "iron_pickaxe", 1);
          }
          if (findBest(bot, PICK_ORDER)) {
            const retry = await safeDigBlock(bot, p, signal);
            if (retry.ok) { if (retry.dug) blocksDug++; continue; }
          }
          say("Meine Spitzhacke ist kaputt! Gib mir eine neue, dann grabe ich weiter.", true);
        }
        stepFailed = true;
        break;
      }
      if (res.dug) blocksDug++;
    }
    if (stepFailed) break;

    const targetFoot = new Vec3(nx, feet.y - 1, nz);
    const moved = await stepInto(bot, targetFoot, signal);
    if (!moved) { stopReason = "stuck"; break; }

    steps++;

    if (steps % 6 === 0) {
      const torch = bot.inventory.items().find((it) => it.name === "torch");
      if (torch) {
        const backFloor = bot.blockAt(new Vec3(feet.x, feet.y - 1, feet.z));
        const backAir = bot.blockAt(new Vec3(feet.x, feet.y, feet.z));
        if (backFloor && !isPassable(backFloor) && backAir && isPassable(backAir)) {
          try {
            await bot.equip(torch, "hand");
            await bot.placeBlock(backFloor, new Vec3(0, 1, 0));
          } catch { /* ignore */ }
        }
      }
    }

    const ore = bot.findBlock({ matching: (b) => b && b.name.endsWith("_ore"), maxDistance: 5 });
    if (ore) {
      lastOre = { name: ore.name, x: ore.position.x, y: ore.position.y, z: ore.position.z };
      if (bot.entity.position.distanceTo(ore.position) <= 3.5 && ore.position.y >= feet.y - 1) {
        const r = await safeDigBlock(bot, ore.position, signal);
        if (r.ok && r.dug) blocksDug++;
      }
    }

    if (steps > 0 && steps % 10 === 0) {
      const curY = bot.entity.position.floored().y;
      say(
        lastOre
          ? `Schon ${steps} Stufen tief (Y=${curY}) und ${germanName(lastOre.name)} entdeckt!`
          : `Schon ${steps} Stufen tief (Höhe Y=${curY}), ich grabe weiter!`,
        true
      );
    }
  }

  const endY = bot.entity.position.floored().y;
  if (stopReason === "bedrock" || stopReason === "bedrock_level") {
    say(`Geschafft! Ich bin beim Bedrock auf Höhe Y=${endY} (${steps} Stufen tief)!`, true);
  } else if (stopReason === "target_depth" || stopReason === "done") {
    say(
      lastOre
        ? `Treppe fertig (${steps} Stufen, Y=${endY}) und ${germanName(lastOre.name)} gefunden!`
        : `Treppe fertig! ${steps} Stufen runter bis Höhe Y=${endY}. Start war bei ${start.x} ${start.y} ${start.z}.`,
      true
    );
  } else if (stopReason === "stuck" && steps > 0) {
    say(`Nach ${steps} Stufen (Y=${endY}) klemmt es hier — komm gern mal schauen!`, true);
  }

  return { dug: steps, blocksDug, endY, stopReason, ore: lastOre };
}

const GLASS = ["glass", "glass_pane"];

export async function setWindow(bot, say) {
  const pane = bot.inventory.items().find((it) => GLASS.includes(it.name));
  if (!pane) {
    say("Für Fenster brauch ich Glas oder Glasscheiben. Sand im Ofen schmelzen gibt Glas!", true);
    return { placed: 0 };
  }
  const pos = bot.entity.position.floored();
  let placed = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const spot = bot.blockAt(pos.offset(dx, 1, dz));
    const under = bot.blockAt(pos.offset(dx, 0, dz));
    if (!spot || !isPassable(spot) || !under || isPassable(under)) continue;
    try {
      await bot.equip(pane, "hand");
      await bot.placeBlock(under, new Vec3(0, 1, 0));
      placed++;
    } catch { /* occupied */ }
  }
  say(placed ? `${placed} Fenster eingesetzt!` : "Hier ist keine freie Wandstelle für ein Fenster.", true);
  return { placed };
}

export async function goHome(bot, say, mem) {
  if (!mem.home) {
    say("Ich hab noch kein eigenes Haus. Sag 'bau ein Haus', dann leg ich los!", true);
    return { went: false };
  }
  try {
    await bot.pathfinder.goto(new goals.GoalNear(mem.home.x, mem.home.y, mem.home.z, 2));
    say("Ich bin wieder zu Hause!", true);
    return { went: true };
  } catch {
    say("Der Weg nach Hause ist leider versperrt.", true);
    return { went: false };
  }
}

export async function scout(bot, say, signal, mem) {
  say("Ich dreh mal eine Runde und schau nach Dorf, Tieren und Erz!", true);
  const start = bot.entity.position.clone();
  const heading = Math.random() * Math.PI * 2;
  const tx = Math.round(start.x + Math.cos(heading) * 40);
  const tz = Math.round(start.z + Math.sin(heading) * 40);
  try { await bot.pathfinder.goto(new goals.GoalNear(tx, start.y, tz, 4)); } catch { /* ok */ }
  if (!signal()) return { found: [] };
  const found = [];
  const villager = Object.values(bot.entities).find((e) => e.name === "villager");
  if (villager) {
    const p = villager.position.floored();
    mem.village = { x: p.x, y: p.y, z: p.z };
    found.push(`Dorf bei ${p.x} ${p.z}`);
  }
  const ore = bot.findBlock({ matching: (b) => b && b.name.endsWith("_ore"), maxDistance: 16 });
  if (ore) {
    mem.ore = { name: ore.name, x: ore.position.x, y: ore.position.y, z: ore.position.z };
    found.push(`${germanName(ore.name)} bei ${ore.position.x} ${ore.position.y} ${ore.position.z}`);
  }
  const food = bot.findBlock({ matching: (b) => b && ["wheat", "carrots", "potatoes", "sweet_berry_bush"].includes(b.name), maxDistance: 16 });
  if (food) found.push(`${germanName(food.name)} bei ${food.position.x} ${food.position.z}`);
  saveMemory(mem);
  try { await bot.pathfinder.goto(new goals.GoalNear(start.x, start.y, start.z, 3)); } catch { /* stay */ }
  say(found.length ? `Auf der Runde gesehen: ${found.join(", ")}!` : "Bin zurück — nichts Besonderes entdeckt.", true);
  return { found };
}

export async function huntFood(bot, say, signal) {
  const animals = ["cow", "pig", "sheep", "chicken"];
  const mob = Object.values(bot.entities)
    .filter((e) => animals.includes(e.name))
    .sort((a, b) => bot.entity.position.distanceTo(a.position) - bot.entity.position.distanceTo(b.position))[0];

  if (!mob) {
    const crop = bot.findBlock({ matching: (b) => b && ["wheat", "carrots", "potatoes"].includes(b.name) && (b.metadata ?? 0) >= 7, maxDistance: 24 });
    if (crop) {
      await bot.collectBlock.collect(crop, { ignoreNoPath: true, timeout: 15000 });
      say("Ich hab frisches Essen vom Feld geholt!", true);
      return { got: crop.name };
    }
    say("Kein Tier und kein reifes Feld in Sicht.", true);
    return { got: null };
  }
  await equipBest(bot, SWORD_ORDER);
  say("Ich hol uns was zu essen!", true);
  try {
    for (let hit = 0; hit < 6 && signal(); hit++) {
      if (!mob.isValid) break;
      if (bot.entity.position.distanceTo(mob.position) > 3) {
        await bot.pathfinder.goto(new goals.GoalNear(mob.position.x, mob.position.y, mob.position.z, 2));
      }
      bot.attack(mob);
      await sleep(600);
    }
  } catch { /* fled */ }
  return { got: mob.name };
}

/**
 * German -> Minecraft 1.21.11 item lookup + dynamic registry fallback so MinoBotto
 * can craft ANY item in Minecraft!
 */
const GERMAN_TO_MC = {
  boot: "oak_boat", eichenboot: "oak_boat", fichtenboot: "spruce_boat",
  laterne: "lantern", seelaterne: "sea_lantern", fackel: "torch", fackeln: "torch",
  bücherregal: "bookshelf", buecherregal: "bookshelf", buch: "book", papier: "paper",
  amboss: "anvil", kompass: "compass", uhr: "clock", karte: "map",
  kolben: "piston", haftkolben: "sticky_piston", beobachter: "observer", trichter: "hopper",
  zaubertisch: "enchanting_table", braustand: "brewing_stand", schleifstein: "grindstone",
  schmelzofen: "blast_furnace", räucherofen: "smoker", ofen: "furnace",
  kiste: "chest", truhe: "chest", fass: "barrel", endertruhe: "ender_chest",
  werkbank: "crafting_table", leiter: "ladder", zaun: "oak_fence", zauntor: "oak_fence_gate",
  tür: "oak_door", tuer: "oak_door", falltür: "oak_trapdoor", knopf: "oak_button", hebel: "lever",
  druckplatte: "oak_pressure_plate", schiene: "rail", antriebsschiene: "powered_rail", lore: "minecart",
  eimer: "bucket", wassereimer: "water_bucket", lavaeimer: "lava_bucket", schere: "shears", angel: "fishing_rod", feuerzeug: "flint_and_steel",
  armbrust: "crossbow", bogen: "bow", pfeil: "arrow", pfeile: "arrow", schild: "shield",
  tnt: "tnt", kuchen: "cake", brot: "bread", keks: "cookie", goldapfel: "golden_apple",
  bett: "red_bed", teppich: "red_carpet", wolle: "white_wool", glas: "glass", glasscheibe: "glass_pane",
  plattenspieler: "jukebox", notenblock: "note_block", rüstungsständer: "armor_stand",
  rahmen: "item_frame", gemälde: "painting", blumentopf: "flower_pot", schild_tafel: "oak_sign",
  schneeblock: "snow_block", ziegel: "bricks", steinziegel: "stone_bricks",
  holzschwert: "wooden_sword", steinschwert: "stone_sword", kupferschwert: "copper_sword",
  eisenschwert: "iron_sword", diamantschwert: "diamond_sword",
  holzspitzhacke: "wooden_pickaxe", steinspitzhacke: "stone_pickaxe", kupferspitzhacke: "copper_pickaxe",
  eisenspitzhacke: "iron_pickaxe", diamantspitzhacke: "diamond_pickaxe",
  eisenhelm: "iron_helmet", eisenbrustpanzer: "iron_chestplate", eisenhose: "iron_leggings", eisenstiefel: "iron_boots",
  kupferhelm: "copper_helmet", kupferbrustpanzer: "copper_chestplate", kupferhose: "copper_leggings", kupferstiefel: "copper_boots",
  diamanthelm: "diamond_helmet", diamantbrustpanzer: "diamond_chestplate", diamanthose: "diamond_leggings", diamantstiefel: "diamond_boots",
};

export function resolveAnyItemName(bot, query) {
  const q = String(query || "").toLowerCase().trim().replace(/\s+/g, "_");
  if (!q) return null;
  const itemsByName = bot.registry?.itemsByName || {};
  if (itemsByName[q]) return q;
  const clean = q.replace(/_/g, "");
  if (GERMAN_TO_MC[q] && (!Object.keys(itemsByName).length || itemsByName[GERMAN_TO_MC[q]])) return GERMAN_TO_MC[q];
  if (GERMAN_TO_MC[clean] && (!Object.keys(itemsByName).length || itemsByName[GERMAN_TO_MC[clean]])) return GERMAN_TO_MC[clean];
  // Partial lookup in GERMAN_TO_MC
  for (const [de, mc] of Object.entries(GERMAN_TO_MC)) {
    if (clean.includes(de) || de.includes(clean)) {
      if (!Object.keys(itemsByName).length || itemsByName[mc]) return mc;
    }
  }
  // Direct registry substring fallback (handles English names like "spyglass", "observer", "lantern")
  for (const name of Object.keys(itemsByName)) {
    if (name === q || name.endsWith("_" + q)) return name;
  }
  return null;
}

/**
 * Recursive dependency-resolving crafter (up to depth 3):
 * resolves planks -> sticks -> intermediate parts -> final item automatically!
 */
async function craftRecursive(bot, itemName, times = 1, depth = 0, table = null) {
  if (depth > 3) return false;
  const id = itemId(bot, itemName);
  if (!id) return false;

  // Direct recipe available right now?
  let recipes = bot.recipesFor(id, null, 1, table || null) || [];
  if (!recipes.length && table) recipes = bot.recipesFor(id, null, 1, null) || [];
  if (recipes.length) {
    try {
      return await craftVerified(bot,itemName,recipes[0],times,recipes[0].requiresTable ? table : null);
    } catch { /* try sub-ingredients */ }
  }

  // Inspect ALL recipes (sorted so recipes using materials we ALREADY carry come first — never skips spruce/cherry planks!)
  const allRecipes = typeof bot.recipesAll === "function" ? (bot.recipesAll(id, null, table || null) || []) : [];
  const scored = [...allRecipes].sort((a, b) => {
    const score = (rec) => (rec.delta || []).reduce((s, d) => {
      if (d.count >= 0) return s;
      const n = bot.registry?.items?.[d.id]?.name;
      return s + (n && count(bot, (it) => it.name === n) > 0 ? 1 : 0);
    }, 0);
    return score(b) - score(a);
  });

  for (const rec of scored) {
    const delta = rec.delta || [];
    let resolvedAll = true;
    for (const d of delta) {
      if (d.count >= 0) continue;
      const needQty = Math.abs(d.count) * times;
      const ingName = bot.registry?.items?.[d.id]?.name;
      if (!ingName) { resolvedAll = false; break; }
      const haveQty = count(bot, (it) => it.name === ingName);
      if (haveQty < needQty) {
        const subOk = await craftRecursive(bot, ingName, Math.ceil(needQty - haveQty), depth + 1, table);
        if (!subOk) { resolvedAll = false; break; }
      }
    }
    if (resolvedAll) {
      if (await craftOne(bot, itemName, times, table)) return true;
    }
  }
  return false;
}

/**
 * Walks directly to the nearest crafting table (or places one) and crafts useful items
 * from carried materials ("BAUE ETWAS AUF DER WERKBANK", "crafte etwas")!
 */
export async function craftAtTable(bot, say, opts = {}) {
  const { allowCheat = false } = opts;
  await prepareWoodIntermediates(bot, 8, 4);
  const table = await ensureCraftingTable(bot);
  if (!table) {
    say("Ich seh keine Werkbank und hab gerade kein Holz für eine neue!", true);
    return { made: [], reason: "no_table" };
  }

  const made = [];
  // Priority list of useful things to craft on the table from real carried ingredients
  const tryOrder = [
    "diamond_pickaxe", "iron_pickaxe", "copper_pickaxe", "stone_pickaxe", "wooden_pickaxe",
    "diamond_sword", "iron_sword", "copper_sword", "stone_sword", "wooden_sword",
    "iron_helmet", "copper_helmet", "iron_chestplate", "copper_chestplate",
    "shield", "torch", "chest", "furnace", "lantern", "oak_door", "spruce_door", "stick",
  ];
  for (const itemName of tryOrder) {
    // Skip tools we already have of equal/better tier unless nothing else crafted
    if (itemName.endsWith("_pickaxe") && findBest(bot, PICK_ORDER)) continue;
    if (itemName.endsWith("_sword") && findBest(bot, SWORD_ORDER)) continue;
    if (await craftOne(bot, itemName, 1, table)) {
      made.push(germanName(itemName));
      if (/(helmet|chestplate|leggings|boots|shield)$/.test(itemName)) {
        await equipArmor(bot, say, { silent: true });
      }
      if (made.length >= 3) break;
    }
  }

  // If he already had all tools, craft torches / chest / sticks / door from whatever he carries!
  if (!made.length) {
    for (const extra of ["torch", "chest", "furnace", "oak_door", "spruce_door", "birch_door", "stick", "oak_planks", "spruce_planks"]) {
      if (await craftOne(bot, extra, 1, table)) {
        made.push(germanName(extra));
        break;
      }
    }
  }

  if (made.length) {
    say(`Auf der Werkbank gecraftet: ${made.join(", ")}!`, true);
    return { made };
  }

  if (allowCheat) {
    if (await cheatGive(bot, "iron_pickaxe", 1)) {
      say("An der Werkbank fehlte Material — hab per Cheat eine Eisenspitzhacke geholt!", true);
      return { made: ["Eisenspitzhacke"], cheated: true };
    }
  }
  say("Ich stehe an der Werkbank, aber mir fehlt Holz, Stein oder Erz im Rucksack zum Craften!", true);
  return { made: [], reason: "no_materials" };
}

/**
 * Breaks a specific nearby utility block (crafting_table, furnace, chest) and picks up its drop!
 */
export async function breakAndCollectBlock(bot, say, blockName, label) {
  const blk = bot.findBlock({ matching: (b) => b && b.name === blockName, maxDistance: 16 });
  if (!blk) {
    say(`Ich seh leider kein ${label} in der Nähe!`, true);
    return { broken: false, reason: "not_found" };
  }
  if (bot.entity.position.distanceTo(blk.position) > 4.0 && bot.pathfinder?.goto) {
    try {
      await bot.pathfinder.goto(new goals.GoalNear(blk.position.x, blk.position.y, blk.position.z, 2.5));
    } catch {
      say(`Ich komm leider nicht ans ${label} ran.`, true);
      return { broken: false, reason: "no_path" };
    }
  }
  try {
    bot.pathfinder?.setGoal?.(null);
    await equipBestToolFor(bot, blk);
    await bot.dig(blk);
    await sleep(300);
    // Walk right onto the block's spot to pick up the drop!
    if (bot.pathfinder?.goto) {
      try { await bot.pathfinder.goto(new goals.GoalNear(blk.position.x, blk.position.y, blk.position.z, 0.7)); } catch { /* ok */ }
    }
    say(`Hab ${label} abgebaut und eingepackt!`, true);
    return { broken: true, block: blockName };
  } catch (err) {
    say(`Ich konnte ${label} gerade nicht abbauen.`, true);
    return { broken: false, error: err.message };
  }
}

/**
 * Truthful check for "hast du ein <item>?" — checks real inventory and offers to craft it!
 */
export function checkHasItem(bot, say, query) {
  const mc = resolveAnyItemName(bot, query);
  const items = bot.inventory?.items?.() || [];
  const found = mc
    ? items.filter((it) => it.name === mc)
    : items.filter((it) => it.name.includes(String(query || "").toLowerCase()));
  const total = found.reduce((s, i) => s + i.count, 0);
  const label = mc ? germanName(mc) : query;
  if (total > 0) {
    say(`Ja! Ich hab ${total}x ${label} im Rucksack!`, true);
    return { has: true, count: total, item: mc || query };
  }
  say(`Nein, ${label} hab ich noch nicht dabei — sag 'crafte ${label}', dann mach ich eins!`, true);
  return { has: false, count: 0, item: mc || query };
}

/**
 * Universal crafter: handles smart tier shortcuts (schwert/spitzhacke/ruestung)
 * AND ANY arbitrary Minecraft item in the 1.21.11 registry!
 */
export async function craftAnyItem(bot, say, query, opts = {}) {
  const { allowCheat = false, silent = false, count: times = 1 } = opts;
  const knownShortcuts = new Set([
    "schwert", "spitzhacke", "axt", "schaufel", "hacke", "helm", "brustpanzer",
    "hose", "stiefel", "ruestung", "armor", "schild", "bogen", "pfeile",
    "fackeln", "ofen", "kiste", "tuer", "bett", "brot", "werkbank", "bretter", "stock", "tnt", "feuerzeug",
  ]);
  const qNorm = String(query || "").toLowerCase().trim();
  if (knownShortcuts.has(qNorm)) {
    return craftSmart(bot, say, qNorm, { allowCheat, silent });
  }

  const mcName = resolveAnyItemName(bot, qNorm);
  if (!mcName) {
    if (!silent) say(`Ich kenne das Item '${query}' leider nicht — sag mir gern den genauen Minecraft-Namen!`, true);
    return { made: [], reason: "unknown_item" };
  }

  await prepareWoodIntermediates(bot, 8, 4);
  const table = await ensureCraftingTable(bot);

  if (await craftRecursive(bot, mcName, times, 0, table)) {
    if (/(helmet|chestplate|leggings|boots|shield)$/.test(mcName)) {
      await equipArmor(bot, say, { silent: true });
    }
    if (!silent) say(`${germanName(mcName)} erfolgreich gecraftet!`, true);
    return { made: [germanName(mcName)], item: mcName };
  }

  if (allowCheat && await cheatGive(bot, mcName, times)) {
    if (/(helmet|chestplate|leggings|boots|shield)$/.test(mcName)) {
      await equipArmor(bot, say, { silent: true });
    }
    if (!silent) say(`Material fehlte — hab ${times}x ${germanName(mcName)} per Cheat geholt!`, true);
    return { made: [germanName(mcName)], item: mcName, cheated: true };
  }

  if (!silent) say(`Für ${germanName(mcName)} fehlen mir noch Zutaten im Rucksack!`, true);
  return { made: [], item: mcName, reason: "missing_ingredients" };
}

/**
 * Hunting-dog Pointing!
 * Steps slightly toward the target, stops, turns head & body squarely at it,
 * holds a classic dog crouch-point + arm-swing gesture, and calls out direction & distance!
 */
export async function pointAt(bot, say, targetPos, label = "Ziel") {
  if (!bot.entity || !targetPos) return { pointed: false };
  const p = bot.entity.position;
  const dx = targetPos.x + 0.5 - p.x;
  const dy = targetPos.y + 0.5 - (p.y + 1.62);
  const dz = targetPos.z + 0.5 - p.z;
  const dist = Math.round(Math.hypot(dx, dy, dz));

  // Compass direction in German
  const dirNS = dz < -1 ? "Norden" : dz > 1 ? "Süden" : "";
  const dirEW = dx > 1 ? "Osten" : dx < -1 ? "Westen" : "";
  const compass = [dirNS, dirEW].filter(Boolean).join("-") || "direkt hier";
  const vert = targetPos.y > Math.floor(p.y) + 2 ? " (oben)" : targetPos.y < Math.floor(p.y) - 2 ? " (unten)" : "";

  try {
    bot.pathfinder?.setGoal?.(null);
    if (typeof bot.lookAt === "function") {
      await bot.lookAt(new Vec3(targetPos.x + 0.5, targetPos.y + 0.5, targetPos.z + 0.5), true);
    }
    // Dog pointer stance: crouch-freeze + arm point twice!
    if (typeof bot.setControlState === "function") {
      bot.setControlState("sneak", true);
    }
    for (let i = 0; i < 2; i++) {
      if (typeof bot.swingArm === "function") bot.swingArm("right");
      await sleep(320);
    }
    if (typeof bot.setControlState === "function") {
      bot.setControlState("sneak", false);
    }
  } catch { /* ignore */ }

  say(
    `Da lang! ${label} ist ca. ${dist} Blöcke Richtung ${compass}${vert} (${Math.round(targetPos.x)} ${Math.round(targetPos.y)} ${Math.round(targetPos.z)})!`,
    true
  );
  return { pointed: true, dist, compass, at: { x: Math.round(targetPos.x), y: Math.round(targetPos.y), z: Math.round(targetPos.z) } };
}

/**
 * Expanding-Spiral Resource Search Algorithm!
 * Scans local area first, then systematically walks an expanding spiral (r=24, 48, 72)
 * looking for requested blocks, ores, mobs, or villages, remembers hits, and points like a hunting dog!
 */
export async function searchResource(bot, say, signal, query, mem) {
  const q = String(query || "").toLowerCase();
  const resourceDefs = {
    eisen: { blocks: ["iron_ore", "deepslate_iron_ore"], label: "Eisenerz", underground: true },
    kohle: { blocks: ["coal_ore", "deepslate_coal_ore"], label: "Kohleerz", underground: false },
    kupfer: { blocks: ["copper_ore", "deepslate_copper_ore"], label: "Kupfererz", underground: false },
    gold: { blocks: ["gold_ore", "deepslate_gold_ore"], label: "Golderz", underground: true },
    diamant: { blocks: ["diamond_ore", "deepslate_diamond_ore"], label: "Diamanterz", underground: true },
    holz: { blocks: ["oak_log", "spruce_log", "birch_log", "cherry_log", "dark_oak_log", "acacia_log"], label: "Bäume", underground: false },
    sand: { blocks: ["sand", "red_sand"], label: "Sand", underground: false },
    kies: { blocks: ["gravel"], label: "Kies", underground: false },
    ton: { blocks: ["clay"], label: "Ton", underground: false },
    stein: { blocks: ["stone", "deepslate", "cobblestone"], label: "Stein", underground: false },
    schaf: { entities: ["sheep"], label: "Schafe", underground: false },
    tier: { entities: ["cow", "pig", "sheep", "chicken"], label: "Tiere", underground: false },
    dorf: { entities: ["villager"], label: "Dorf", underground: false },
    kiste: { blocks: ["chest", "barrel"], label: "Kiste", underground: false },
    ofen: { blocks: ["furnace", "blast_furnace", "smoker"], label: "Ofen", underground: false },
    bett: { blocks: ["white_bed", "red_bed", "blue_bed", "green_bed", "yellow_bed", "cyan_bed", "pink_bed", "purple_bed", "orange_bed", "black_bed"], label: "Bett", underground: false },
  };

  let spec = null;
  for (const [k, v] of Object.entries(resourceDefs)) {
    if (q.includes(k)) { spec = v; break; }
  }
  if (!spec) {
    const mc = resolveAnyItemName(bot, q);
    spec = mc ? { blocks: [mc], label: germanName(mc), underground: false } : resourceDefs.eisen;
  }

  const scanHere = () => {
    if (spec.entities) {
      const ent = Object.values(bot.entities || {})
        .filter((e) => spec.entities.includes(e.name) && e.position)
        .sort((a, b) => bot.entity.position.distanceTo(a.position) - bot.entity.position.distanceTo(b.position))[0];
      if (ent) return ent.position.floored();
    }
    if (spec.blocks) {
      const set = new Set(spec.blocks);
      const blk = bot.findBlock({ matching: (b) => b && set.has(b.name), maxDistance: 36 });
      if (blk) return blk.position;
    }
    return null;
  };

  // Step 1: Immediate scan
  let found = scanHere();
  if (found) {
    if (mem) {
      mem.resources = mem.resources || {};
      mem.resources[spec.label] = { x: found.x, y: found.y, z: found.z, t: Date.now() };
      saveMemory(mem);
    }
    const ptr = await pointAt(bot, say, found, spec.label);
    return { found: true, label: spec.label, at: ptr.at, hops: 0 };
  }

  // Step 2: Expanding spiral search waypoints (max 8 waypoints across r=24..56)
  say(`Ich starte eine Spiralsuche nach ${spec.label}!`, true);
  const start = bot.entity.position.floored();
  const spiralOffsets = [
    [24, 0], [24, 24], [0, 24], [-24, 24],
    [-24, 0], [-24, -24], [0, -24], [48, 0],
  ];

  let hops = 0;
  for (const [ox, oz] of spiralOffsets) {
    if (!signal()) break;
    hops++;
    try {
      await bot.pathfinder.goto(new goals.GoalNear(start.x + ox, start.y, start.z + oz, 4));
    } catch { /* try next waypoint */ }
    found = scanHere();
    if (found) {
      if (mem) {
        mem.resources = mem.resources || {};
        mem.resources[spec.label] = { x: found.x, y: found.y, z: found.z, t: Date.now() };
        saveMemory(mem);
      }
      const ptr = await pointAt(bot, say, found, spec.label);
      return { found: true, label: spec.label, at: ptr.at, hops };
    }
  }

  // Return toward start & give helpful hint
  try { await bot.pathfinder.goto(new goals.GoalNear(start.x, start.y, start.z, 3)); } catch { /* stay */ }
  say(
    spec.underground
      ? `Hier oben hab ich kein ${spec.label} gefunden — sag 'grabe runter', dann suche ich tief unter der Erde!`
      : `Nach ${hops} Suchpunkten leider kein ${spec.label} in der Umgebung gefunden.`,
    true
  );
  return { found: false, label: spec.label, hops };
}

/**
 * Checks which items from MinoBotto's Basic Equipment are missing!
 */
const KIT = {
  spitzhacke: [PICK_ORDER,1,"stone_pickaxe"], axt: [AXE_ORDER,1,"stone_axe"],
  schaufel: [SHOVEL_ORDER,1,"stone_shovel"], schwert: [SWORD_ORDER,1,"stone_sword"],
  fackeln: [["torch"],8,"torch"],
  brot: [["cooked_beef","cooked_porkchop","cooked_chicken","cooked_mutton","bread","baked_potato",
    "golden_carrot","apple","carrot","cooked_cod","cooked_salmon","sweet_berries"],4,"bread"],
};
function kitCount(bot, kind) {
  return count(bot,it => KIT[kind][0].includes(it.name));
}
export function missingBasicKit(bot) {
  return Object.keys(KIT).filter(kind => kitCount(bot,kind) < KIT[kind][1]);
}

/**
 * Restores missing Basic Equipment via crafting (and optional cheat fallback if authorized).
 */
export async function ensureBasicKit(bot, say, opts = {}) {
  const { allowCheat = false, silent = false } = opts;
  const missing = missingBasicKit(bot);
  if (!missing.length) return { restored: [] };

  const restored = [];
  for (const kind of missing) {
    const res = await craftSmart(bot, say, kind, { allowCheat, silent: true });
    if (res.made?.length) restored.push(...res.made);
  }
  await equipArmor(bot, say, { silent: true, allowCheat: false });

  if (!silent && restored.length) {
    say(`Hab meine Grundausrüstung wieder aufgefüllt: ${restored.slice(0, 4).join(", ")}!`, true);
  }
  return { restored, stillMissing: missingBasicKit(bot) };
}

// Idle maintenance performs one small job. Do not travel, build a table or swap the
// player's chosen tool merely because the backpack is low. Failed grants also cool down.
const upkeepState = new WeakMap();
function upkeepFor(bot) {
  if (!upkeepState.has(bot)) upkeepState.set(bot,{ busy:false, nextGrant:0, retry:new Map() });
  return upkeepState.get(bot);
}
export async function maintainInventory(bot, memory = {}, {allowCheat=false,signal=()=>true} = {}) {
  const state = upkeepFor(bot);
  if (state.busy || !signal() || bot.currentWindow) return {gained:0,stored:0};
  state.busy=true;
  try {
    const {stored} = await stowExcess(bot,memory,{signal});
    if (stored || !signal()) return {stored,gained:0};
    const missing=missingBasicKit(bot);
    const kind=['fackeln','brot','spitzhacke','axt','schaufel','schwert'].find(k => missing.includes(k) && (state.retry.get(k) ?? 0)<=Date.now());
    if (!kind) return {stored:0,gained:0};
    const [names,target,basic]=KIT[kind], before=kitCount(bot,kind);
    const pos = memory.supplyChest;
    if (pos && [pos.x,pos.y,pos.z].every(Number.isSafeInteger) && signal()) {
      const at = new Vec3(pos.x,pos.y,pos.z);
      if (bot.entity?.position?.distanceTo(at.offset(.5,.5,.5)) <= 4 && ['barrel','chest'].includes(bot.blockAt(at)?.name)) {
        let win;
        try {
          win = await bot.openContainer(bot.blockAt(at));
          const stocks = win.containerItems().filter(i=>i.name===basic);
          if (stocks.length && stocks.every(i=>!i.nbt && !i.components?.length && !i.componentMap?.size) && signal()) {
            const n = Math.min(target-before,stocks[0].count);
            if (n>0 && fitsPlainGrant(bot,basic,n)) await win.withdraw(stocks[0].type,null,n);
          }
        } catch { /* inaccessible supply; re-check the real stock */ }
        finally { if(win) await win.close(); }
        const gained=kitCount(bot,kind)-before;
        if(gained>0 || !signal()) return {kind,stored:0,gained:Math.max(0,gained)};
      }
    }
    const table=bot.findBlock({matching:b=>b?.name==='crafting_table',maxDistance:3});
    // Use one recipe batch, and favor ordinary materials over scarce tool tiers.
    const choices=names.length>1 && target===1 ? [basic,'wooden_'+basic.slice(6)] : [basic];
    for (const name of choices) {
      if (!signal()) break;
      if (await craftOne(bot,name,1,table)) break;
    }
    let now=kitCount(bot,kind);
    if (now===before && now<target && allowCheat===true && signal() && state.nextGrant<=Date.now()) {
      state.nextGrant=Date.now()+60_000;
      await cheatGive(bot,basic,target-now);
      now=kitCount(bot,kind);
    }
    if (now<=before) state.retry.set(kind,Date.now()+60_000);
    return {kind,stored:0,gained:Math.max(0,now-before)};
  } finally { state.busy=false; }
}
