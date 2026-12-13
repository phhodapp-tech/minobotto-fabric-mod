/**
 * MinoBotto Minecraft Architecture Engine:
 * - Curated harmonious & high-contrast color palettes (never random!)
 * - Fractal & geometric procedural schematics (Sierpinski, Menger, Cantor, Fibonacci, Mandala)
 * - External JSON structure loader (~/.hermes/profiles/minobotto/structures/*.json)
 * - Complete interior furnishings (beds, chests, furnaces, crafting table, bookshelves, carpets, lanterns, doors, glass)
 * - Never-finished progressive house expansion (phase-by-phase + 1-hour new-estate rotation)
 * - 5-axis Architecture Rating System for kids' builds!
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Vec3 } from "vec3";
import pathfinderPkg from "mineflayer-pathfinder";
import { cheatGive } from "./life.mjs";

import { SafeMovements as Movements } from "./navigation.mjs";
const { goals } = pathfinderPkg;

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const STRUCTURES_DIR = path.resolve(SCRIPT_DIR, "..", "structures");

/**
 * Curated palettes: each has harmonious or intentional high-contrast roles.
 */
export const PALETTES = {
  nordic_spruce: {
    label: "Nordisch Fichte & Stein (harmonisch warm)",
    foundation: "stone_bricks",
    pillar: "stripped_spruce_log",
    wall: "spruce_planks",
    accent: "cobblestone",
    trim: "dark_oak_planks",
    roof: "spruce_planks",
    glass: "glass_pane",
    door: "spruce_door",
    light: "lantern",
    carpet: "red_carpet",
    bed: "red_bed",
  },
  deepslate_quartz: {
    label: "Tiefenschiefer & Quarz (starker Kontrast)",
    foundation: "polished_deepslate",
    pillar: "deepslate_bricks",
    wall: "smooth_quartz",
    accent: "quartz_pillar",
    trim: "deepslate_tiles",
    roof: "deepslate_bricks",
    glass: "cyan_stained_glass_pane",
    door: "dark_oak_door",
    light: "sea_lantern",
    carpet: "light_blue_carpet",
    bed: "cyan_bed",
  },
  cherry_blossom: {
    label: "Kirschblüte & Weiß (japanischer Kontrast)",
    foundation: "polished_diorite",
    pillar: "cherry_log",
    wall: "white_concrete",
    accent: "cherry_planks",
    trim: "dark_oak_planks",
    roof: "cherry_planks",
    glass: "pink_stained_glass_pane",
    door: "cherry_door",
    light: "lantern",
    carpet: "pink_carpet",
    bed: "pink_bed",
  },
  oak_manor: {
    label: "Fachwerk-Herrenhaus (klassisch warm)",
    foundation: "stone_bricks",
    pillar: "oak_log",
    wall: "birch_planks",
    accent: "oak_planks",
    trim: "stripped_oak_log",
    roof: "dark_oak_planks",
    glass: "glass_pane",
    door: "oak_door",
    light: "lantern",
    carpet: "blue_carpet",
    bed: "blue_bed",
  },
  sandstone_oasis: {
    label: "Wüsten-Oase (Sandstein & Terrakotta)",
    foundation: "cut_sandstone",
    pillar: "chiseled_sandstone",
    wall: "smooth_sandstone",
    accent: "orange_terracotta",
    trim: "terracotta",
    roof: "smooth_sandstone",
    glass: "yellow_stained_glass_pane",
    door: "acacia_door",
    light: "lantern",
    carpet: "orange_carpet",
    bed: "orange_bed",
  },
  obsidian_gold: {
    label: "Schwarzstein & Gold (Palast-Kontrast)",
    foundation: "polished_blackstone_bricks",
    pillar: "quartz_pillar",
    wall: "blackstone",
    accent: "gold_block",
    trim: "polished_blackstone",
    roof: "polished_blackstone_bricks",
    glass: "purple_stained_glass_pane",
    door: "crimson_door",
    light: "glowstone",
    carpet: "purple_carpet",
    bed: "purple_bed",
  },
};

export const PALETTE_KEYS = Object.keys(PALETTES);

export const SCHEMATIC_STYLES = [
  "cantor_villa",
  "menger_tower",
  "sierpinski_pavilion",
  "fibonacci_keep",
  "mandala_dome",
];

const REPLACEABLE = new Set([
  "air", "cave_air", "void_air", "short_grass", "tall_grass", "grass", "fern", "large_fern",
  "dandelion", "poppy", "blue_orchid", "allium", "azure_bluet", "red_tulip", "orange_tulip",
  "white_tulip", "pink_tulip", "oxeye_daisy", "cornflower", "lily_of_the_valley", "pink_petals",
  "wildflowers", "leaf_litter", "bush", "dead_bush", "snow", "vine",
]);

const PLAYER_BUILD_MARKERS = [
  "_planks", "_door", "_bed", "_stairs", "_slab", "_fence", "_wall", "_wool", "_carpet",
  "_concrete", "_terracotta", "chest", "barrel", "furnace", "blast_furnace", "smoker",
  "crafting_table", "glass", "glass_pane", "torch", "wall_torch", "lantern", "sea_lantern",
  "glowstone", "bookshelf", "cobblestone", "stone_bricks", "deepslate_bricks", "quartz",
  "stripped_", "carved_pumpkin",
];

function isPlayerBuildBlock(name) {
  if (!name) return false;
  if (
    name.includes("quartz") || name.includes("deepslate_brick") || name.includes("deepslate_tile") ||
    name.includes("polished_") || name.includes("sandstone") || name.includes("blackstone") ||
    name.includes("bricks") || name.includes("glass") || name.includes("lantern")
  ) {
    return true;
  }
  return PLAYER_BUILD_MARKERS.some((m) => (m.startsWith("_") ? name.endsWith(m) : m.endsWith("_") ? name.startsWith(m) : name === m));
}

function isSierpinskiHole(x, z) {
  let a = Math.abs(x);
  let b = Math.abs(z);
  while (a > 0 || b > 0) {
    if (a % 3 === 1 && b % 3 === 1) return true;
    a = Math.floor(a / 3);
    b = Math.floor(b / 3);
  }
  return false;
}

function isMengerHole(x, y, z) {
  let a = Math.abs(x), b = Math.abs(y), c = Math.abs(z);
  while (a > 0 || b > 0 || c > 0) {
    const m = (a % 3 === 1 ? 1 : 0) + (b % 3 === 1 ? 1 : 0) + (c % 3 === 1 ? 1 : 0);
    if (m >= 2) return true;
    a = Math.floor(a / 3);
    b = Math.floor(b / 3);
    c = Math.floor(c / 3);
  }
  return false;
}

/**
 * Generates phased block lists [{ dx, dy, dz, block }] for large architectural builds
 * with fractal/geometric logic and full interior furnishing!
 * Each phase is ~55-120 blocks so MinoBotto expands visibly step by step and NEVER runs out of ideas.
 */
export function generateArchitecturePhase(style, paletteKey, phase = 0) {
  const pal = PALETTES[paletteKey] || PALETTES.nordic_spruce;
  const blocks = [];
  const add = (dx, dy, dz, block) => blocks.push({ dx, dy, dz, block });

  // Phase 0: Grand 9x9 Raised Architectural Foundation Plinth + Fractal Floor Inlay (dy = 0!)
  if (phase === 0) {
    const size = 9;
    for (let x = 0; x < size; x++) {
      for (let z = 0; z < size; z++) {
        const edge = x === 0 || x === size - 1 || z === 0 || z === size - 1;
        let mat = pal.foundation;
        if (!edge) {
          if (style === "sierpinski_pavilion") {
            mat = isSierpinskiHole(x, z) ? pal.accent : pal.wall;
          } else if (style === "mandala_dome") {
            const dist = Math.max(Math.abs(x - 4), Math.abs(z - 4));
            mat = dist % 2 === 0 ? pal.accent : pal.foundation;
          } else {
            mat = (x + z) % 2 === 0 ? pal.foundation : pal.accent;
          }
        }
        add(x, 0, z, mat);
      }
    }
    // Front entrance stoop step!
    add(4, 0, 9, pal.foundation);
    return { title: `Architektur-Sockel & Fraktal-Boden (${size}x${size})`, blocks };
  }

  // Phase 1: Ground Floor Walls (9x9, 4 blocks tall: y=1..4!), Corner Pillars, Recessed Windows, Grand Entrance
  if (phase === 1) {
    const size = 9;
    for (let y = 1; y <= 4; y++) {
      for (let x = 0; x < size; x++) {
        for (let z = 0; z < size; z++) {
          const isEdge = x === 0 || x === size - 1 || z === 0 || z === size - 1;
          if (!isEdge) continue;
          const isCorner = (x === 0 || x === size - 1) && (z === 0 || z === size - 1);
          if (style === "mandala_dome" && isCorner && y >= 3) {
            add(x, y, z, pal.pillar);
            continue;
          }
          // Front grand doorway at z=8, x=4 (y=1,2 open for door)
          if (z === size - 1 && x === 4 && y <= 2) continue;
          if (y === 4) {
            add(x, y, z, isCorner ? pal.pillar : pal.trim);
            continue;
          }
          if (isCorner) {
            add(x, y, z, pal.pillar);
            continue;
          }
          const isWindowX = (z === 0 || z === size - 1) && (x === 2 || x === 6);
          const isWindowZ = (x === 0 || x === size - 1) && (z === 2 || z === 4 || z === 6);
          if ((isWindowX || isWindowZ) && (y === 2 || y === 3)) {
            add(x, y, z, pal.glass);
            continue;
          }
          if ((x === 3 || x === 5 || z === 3 || z === 5) && y === 1) {
            add(x, y, z, pal.accent);
          } else {
            add(x, y, z, pal.wall);
          }
        }
      }
    }
    add(4, 1, 8, pal.door);
    add(3, 3, 9, pal.light);
    add(5, 3, 9, pal.light);
    return { title: "Erdgeschoss-Wände, Säulen, Fenster & Eingangstür", blocks };
  }

  // Phase 2: Complete Ground-Floor Interior Furnishing (on top of dy=0 plinth -> dy=1)!
  if (phase === 2) {
    add(1, 1, 1, pal.bed);
    add(2, 1, 1, pal.bed);
    add(1, 1, 3, "chest");
    add(1, 1, 4, "chest");
    add(7, 1, 1, "crafting_table");
    add(7, 1, 2, "furnace");
    add(7, 1, 3, "furnace");
    add(4, 1, 1, "bookshelf");
    add(5, 1, 1, "bookshelf");
    add(4, 2, 1, "bookshelf");
    add(5, 2, 1, "bookshelf");
    for (let x = 3; x <= 5; x++) {
      for (let z = 3; z <= 5; z++) {
        add(x, 1, z, pal.carpet);
      }
    }
    add(1, 3, 1, pal.light);
    add(7, 3, 1, pal.light);
    add(1, 3, 7, pal.light);
    add(7, 3, 7, pal.light);
    return { title: "Komplette Innenausstattung (Betten, Truhen, Öfen, Bücherregale, Teppich & Licht)", blocks };
  }

  // Phase 3: Fractal / Geometric Second Story (y = 5..8)!
  if (phase === 3) {
    for (let x = 0; x < 9; x++) {
      for (let z = 0; z < 9; z++) {
        if (x === 2 && z === 6) continue;
        if (style === "sierpinski_pavilion" && isSierpinskiHole(x, z)) {
          add(x, 5, z, pal.glass);
        } else {
          add(x, 5, z, (x === 0 || x === 8 || z === 0 || z === 8) ? pal.trim : pal.foundation);
        }
      }
    }
    if (style === "menger_tower") {
      for (let dy = 0; dy < 3; dy++) {
        for (let x = 0; x < 9; x++) {
          for (let z = 0; z < 9; z++) {
            const onShell = x === 0 || x === 8 || z === 0 || z === 8;
            if (!onShell) continue;
            if (isMengerHole(x, dy, z)) add(x, 6 + dy, z, pal.glass);
            else add(x, 6 + dy, z, (x % 3 === 0 && z % 3 === 0) ? pal.pillar : pal.wall);
          }
        }
      }
    } else {
      for (let y = 6; y <= 8; y++) {
        for (let x = 1; x <= 7; x++) {
          for (let z = 1; z <= 7; z++) {
            const edge = x === 1 || x === 7 || z === 1 || z === 7;
            if (!edge) continue;
            const corner = (x === 1 || x === 7) && (z === 1 || z === 7);
            if (corner) add(x, y, z, pal.pillar);
            else if (y === 7 && (x === 4 || z === 4)) add(x, y, z, pal.glass);
            else add(x, y, z, y === 8 ? pal.trim : pal.wall);
          }
        }
      }
      add(0, 6, 0, pal.light);
      add(8, 6, 0, pal.light);
      add(0, 6, 8, pal.light);
      add(8, 6, 8, pal.light);
    }
    return { title: `Obergeschoss im Stil '${style}' mit Balkon & Fraktal-Struktur`, blocks };
  }

  // Phase 4: Sculpted Stepped Roof / Pyramid Dome + Upper Study Furnishing (y = 9..11)!
  if (phase === 4) {
    for (let tier = 0; tier < 3; tier++) {
      const min = 1 + tier;
      const max = 7 - tier;
      for (let x = min; x <= max; x++) {
        for (let z = min; z <= max; z++) {
          const edge = x === min || x === max || z === min || z === max;
          if (!edge && tier < 2) continue;
          const mat = tier === 2 && x === 4 && z === 4 ? pal.light : (edge ? pal.roof : pal.accent);
          add(x, 9 + tier, z, mat);
        }
      }
    }
    add(3, 6, 3, "bookshelf");
    add(5, 6, 3, "bookshelf");
    add(4, 6, 4, pal.carpet);
    add(4, 6, 2, "chest");
    return { title: "Gestuftes Architektur-Dach & Obergeschoss-Ausstattung", blocks };
  }

  // Phase 5+: Endless Expansion Wings on raised plinth (dy = 0..4)!
  const wingNum = phase - 5;
  const wingOffset = [
    { ox: 9, oz: 1, name: "Ost-Flügel (Bibliothek & Werkstatt)" },
    { ox: -5, oz: 1, name: "West-Flügel (Gewächshaus & Garten)" },
    { ox: 1, oz: -5, name: "Nord-Flügel (Schatzkammer)" },
    { ox: 2, oz: 2, oy: 12, name: "Aussichtsturm-Erweiterung" },
  ][wingNum % 4];

  const ox = wingOffset.ox;
  const oz = wingOffset.oz;
  const oy = wingOffset.oy || 0;
  const wSize = 5;

  for (let x = 0; x < wSize; x++) {
    for (let z = 0; z < wSize; z++) {
      add(ox + x, oy, oz + z, (x + z) % 2 === 0 ? pal.foundation : pal.accent);
    }
  }
  for (let y = 1; y <= 3; y++) {
    for (let x = 0; x < wSize; x++) {
      for (let z = 0; z < wSize; z++) {
        const edge = x === 0 || x === wSize - 1 || z === 0 || z === wSize - 1;
        if (!edge) continue;
        const corner = (x === 0 || x === wSize - 1) && (z === 0 || z === wSize - 1);
        if (x === 2 && z === wSize - 1 && y <= 2) continue;
        if (corner) add(ox + x, oy + y, oz + z, pal.pillar);
        else if (y === 2 && (x === 2 || z === 2)) add(ox + x, oy + y, oz + z, pal.glass);
        else add(ox + x, oy + y, oz + z, pal.wall);
      }
    }
  }
  for (let x = 0; x < wSize; x++) {
    for (let z = 0; z < wSize; z++) {
      add(ox + x, oy + 4, oz + z, (x === 2 && z === 2) ? pal.light : pal.roof);
    }
  }
  add(ox + 1, oy + 1, oz + 1, wingNum % 2 === 0 ? "bookshelf" : "chest");
  add(ox + 3, oy + 1, oz + 1, pal.light);
  add(ox + 2, oy + 1, oz + 2, pal.carpet);

  return { title: `Ausbau #${wingNum + 1}: ${wingOffset.name}`, blocks };
}

/**
 * Loads optional custom JSON structure blueprints from ~/.hermes/profiles/minobotto/structures/.
 */
export function listCustomStructures() {
  try {
    if (!fs.existsSync(STRUCTURES_DIR)) return [];
    return fs.readdirSync(STRUCTURES_DIR).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
}

export function loadCustomStructure(filename) {
  const full = path.join(STRUCTURES_DIR, filename);
  return JSON.parse(fs.readFileSync(full, "utf8"));
}

/**
 * Finds a flat, clear natural spot of `size x size` strictly avoiding kids' buildings, water & lava!
 */
export function findGrandBuildSite(bot, size = 9) {
  const base = bot.entity.position.floored();
  let best = null;
  let bestScore = Infinity;

  for (let ox = -14; ox <= 14; ox += 3) {
    for (let oz = -14; oz <= 14; oz += 3) {
      const cx = ox + size / 2;
      const cz = oz + size / 2;
      const dist = Math.hypot(cx, cz);
      if (dist < 4 || dist > 18) continue;

      const startX = base.x + ox;
      const startZ = base.z + oz;
      const heights = [];
      let rejected = false;

      // Check footprint + 2-block protective buffer around kids' buildings!
      for (let dx = -2; dx <= size + 1 && !rejected; dx++) {
        for (let dz = -2; dz <= size + 1 && !rejected; dz++) {
          const x = startX + dx;
          const z = startZ + dz;
          let groundY = null;
          for (let y = base.y + 5; y >= base.y - 5; y--) {
            const b = bot.blockAt(new Vec3(x, y, z));
            if (!b) continue;
            if (isPlayerBuildBlock(b.name)) { rejected = true; break; }
            if ((b.name.includes("water") || b.name.includes("lava")) && dx >= 0 && dx < size && dz >= 0 && dz < size) {
              rejected = true;
              break;
            }
            if (groundY === null && !REPLACEABLE.has(b.name) && !b.name.endsWith("_leaves")) {
              groundY = y;
            }
          }
          if (!rejected && dx >= 0 && dx < size && dz >= 0 && dz < size) {
            if (groundY === null) { rejected = true; break; }
            heights.push(groundY);
          }
        }
      }
      if (rejected || heights.length !== size * size) continue;

      const sorted = [...heights].sort((a, b) => a - b);
      const groundY = sorted[Math.floor(sorted.length / 2)];
      let flatness = 0;
      for (const h of heights) {
        const diff = Math.abs(h - groundY);
        if (diff > 3) { rejected = true; break; }
        flatness += diff * 2;
      }
      if (rejected) continue;

      const score = flatness + dist * 0.6;
      if (score < bestScore) {
        bestScore = score;
        best = new Vec3(startX, groundY + 1, startZ);
      }
    }
  }
  return best;
}

/**
 * Mental Spatial Map of MinoBotto's house so he never gets lost or trapped inside!
 */
export function buildMentalMap(origin, size = 9) {
  const doorX = origin.x + Math.floor(size / 2);
  const doorZ = origin.z + size - 1;
  return {
    origin: { x: origin.x, y: origin.y, z: origin.z },
    size,
    center: { x: origin.x + Math.floor(size / 2), y: origin.y + 1, z: origin.z + Math.floor(size / 2) },
    entranceIn: { x: doorX, y: origin.y + 1, z: doorZ - 1 },
    entranceOut: { x: doorX, y: origin.y, z: doorZ + 2 },
    outsidePerimeter: [
      { x: origin.x - 2, y: origin.y, z: origin.z - 2 },
      { x: origin.x + size + 1, y: origin.y, z: origin.z - 2 },
      { x: origin.x + size + 1, y: origin.y, z: origin.z + size + 1 },
      { x: origin.x - 2, y: origin.y, z: origin.z + size + 1 },
    ],
  };
}

/**
 * Checks if the build footprint is free and clears natural obstacles (trees, leaves, grass, dirt bumps)
 * BEFORE placing any blocks! Strictly skips player-built blocks!
 */
export async function clearArchitectureSite(bot, origin, size, signal, placeAtFn) {
  let cleared = 0;
  for (let dx = 0; dx < size && signal(); dx++) {
    for (let dz = 0; dz < size && signal(); dz++) {
      // Fill any air/water gap underneath plinth (dy = -1)
      const belowPos = new Vec3(origin.x + dx, origin.y - 1, origin.z + dz);
      const below = bot.blockAt(belowPos);
      if (below && (REPLACEABLE.has(below.name) || below.name.includes("water"))) {
        if (placeAtFn) await placeAtFn(bot, ["dirt", "cobblestone", "stone_bricks"], belowPos.x, belowPos.y, belowPos.z);
      }
      // Clear natural obstacles from dy = 0..4
      for (let dy = 0; dy <= 4 && signal(); dy++) {
        const p = new Vec3(origin.x + dx, origin.y + dy, origin.z + dz);
        const b = bot.blockAt(p);
        if (!b || b.name === "air" || b.name === "cave_air" || b.name === "void_air") continue;
        if (isPlayerBuildBlock(b.name)) continue; // NEVER break kids' builds!
        const isNaturalObstacle =
          REPLACEABLE.has(b.name) ||
          b.name.endsWith("_leaves") ||
          b.name.endsWith("_log") ||
          ["dirt", "grass_block", "sand", "gravel", "snow_block", "stone"].includes(b.name);
        if (!isNaturalObstacle) continue;
        if (bot.entity.position.distanceTo(p.offset(0.5, 0.5, 0.5)) > 4.2 && bot.pathfinder?.goto) {
          try { await bot.pathfinder.goto(new goals.GoalNear(p.x, p.y, p.z, 3)); } catch { continue; }
        }
        try {
          bot.pathfinder?.setGoal?.(null);
          await bot.dig(b);
          cleared++;
        } catch { /* skip */ }
      }
    }
  }
  return cleared;
}

/**
 * Guides MinoBotto cleanly outside his own house using his Mental Map so he never traps himself!
 */
export async function exitHouseUsingMap(bot, map) {
  if (!map?.entranceOut || !bot.pathfinder?.goto) return;
  const p = bot.entity.position;
  const inBox =
    p.x >= map.origin.x - 0.5 && p.x <= map.origin.x + map.size + 0.5 &&
    p.z >= map.origin.z - 0.5 && p.z <= map.origin.z + map.size + 0.5;
  if (inBox) {
    try {
      await bot.pathfinder.goto(new goals.GoalNear(map.entranceIn.x, map.entranceIn.y, map.entranceIn.z, 1));
      await bot.pathfinder.goto(new goals.GoalNear(map.entranceOut.x, map.entranceOut.y, map.entranceOut.z, 1));
    } catch { /* try direct */ }
  }
}

/**
 * Places a single architecture phase using pre-build site clearing + spatial mental map!
 */
export async function buildArchitecturePhase(bot, say, signal, memory, placeAtFn, opts = {}) {
  const { allowCheat = true, forceNew = false, styleHint = null, paletteHint = null } = opts;
  const ONE_HOUR_MS = 60 * 60 * 1000;
  const now = Date.now();

  let project = memory?.project || null;
  const expired = project && (now - (project.startedAt || 0) >= ONE_HOUR_MS);
  const tooFar = project && project.origin && bot.entity?.position
    && Math.hypot(bot.entity.position.x - project.origin.x, bot.entity.position.z - project.origin.z) > 48;
  if (!project || forceNew || expired || tooFar) {
    const site = findGrandBuildSite(bot, 9);
    if (!site) {
      say("Hier ist kein großer freier Platz fern von euren Häusern — komm auf eine freie Fläche!", true);
      return { placed: 0, reason: "no_site" };
    }
    const style = styleHint || SCHEMATIC_STYLES[Math.floor(Math.random() * SCHEMATIC_STYLES.length)];
    const palette = paletteHint || PALETTE_KEYS[Math.floor(Math.random() * PALETTE_KEYS.length)];
    const map = buildMentalMap(site, 9);
    project = {
      id: `estate_${now}`,
      style,
      palette,
      origin: { x: site.x, y: site.y, z: site.z },
      map,
      cleared: false,
      startedAt: now,
      phase: 0,
      placedTotal: 0,
    };
    if (memory) {
      memory.project = project;
      memory.home = { x: site.x, y: site.y, z: site.z, size: 9, style, palette };
    }
    say(
      expired
        ? `Eine Stunde ist um — ich starte ein neues Meisterwerk (${PALETTES[palette].label})!`
        : tooFar
          ? `Mein altes Bauprojekt ist weit weg — ich starte hier bei dir ein neues (${PALETTES[palette].label})!`
          : `Neues Bauprojekt gestartet: ${style} mit ${PALETTES[palette].label}! Ich räume erst das Baugelände frei.`,
      true
    );
  }
  if (!project.map) project.map = buildMentalMap(project.origin, 9);

  const origin = new Vec3(project.origin.x, project.origin.y, project.origin.z);

  // Pre-build clearing BEFORE Phase 0 so trees/grass/bumps never cause holes!
  if (project.phase === 0 && !project.cleared) {
    const cleared = await clearArchitectureSite(bot, origin, 9, signal, placeAtFn);
    project.cleared = true;
    if (cleared > 0) say(`Bauplatz geprüft & ${cleared} Hindernisse geräumt — jetzt geht's los!`, true);
  }

  // Navigate OUTSIDE before exterior/wall/roof phases using our Mental Map so we don't get trapped inside!
  if (project.phase === 1 || project.phase >= 3) {
    await exitHouseUsingMap(bot, project.map);
  }

  const spec = generateArchitecturePhase(project.style, project.palette, project.phase);
  say(`Bauphase ${project.phase + 1}: ${spec.title}!`, true);

  // Count required materials for this phase and provision via cheatGive if authorized!
  const needed = new Map();
  for (const b of spec.blocks) {
    needed.set(b.block, (needed.get(b.block) || 0) + 1);
  }
  if (allowCheat) {
    for (const [blockName, reqCount] of needed.entries()) {
      const cur = bot.inventory.items().filter((it) => it.name === blockName).reduce((s, i) => s + i.count, 0);
      if (cur < reqCount) {
        await cheatGive(bot, blockName, Math.min(64, reqCount - cur));
      }
    }
  }

  // Never break kids' blocks while building!
  const prevMovements = bot.pathfinder?.movements;
  if (bot.pathfinder && Movements && bot.registry) {
    try {
      const m = new Movements(bot);
      m.canDig = false;
      m.canOpenDoors = true;
      m.allowSprinting = false;
      bot.pathfinder.setMovements(m);
    } catch { /* ignore */ }
  }

  let placed = 0;
  try {
    // Sort bottom-up so every upper block has support below it!
    const ordered = [...spec.blocks].sort((a, b) => a.dy - b.dy || a.dx - b.dx || a.dz - b.dz);
    for (const item of ordered) {
      if (!signal()) break;
      const wx = origin.x + item.dx;
      const wy = origin.y + item.dy;
      const wz = origin.z + item.dz;
      const ok = await placeAtFn(bot, [item.block], wx, wy, wz);
      if (ok) placed++;
    }
  } finally {
    if (prevMovements && bot.pathfinder) {
      try { bot.pathfinder.setMovements(prevMovements); } catch { /* ignore */ }
    }
  }

  if (placed > 0 || !signal()) {
    project.phase++;
    project.placedTotal = (project.placedTotal || 0) + placed;
    if (memory) memory.project = project;
  }

  say(
    placed > 0
      ? `Phase ${project.phase} fertig (${placed} Blöcke, gesamt ${project.placedTotal})! Mein Haus wächst immer weiter.`
      : "Ich brauch noch Material oder freien Platz für diese Bauphase!",
    true
  );

  return { placed, phase: project.phase, placedTotal: project.placedTotal, style: project.style, palette: project.palette, origin: project.origin };
}

/**
 * Repairs any missing holes across all already-built phases (0..project.phase-1) using the Mental Map!
 */
export async function repairHouse(bot, say, signal, memory, placeAtFn, opts = {}) {
  const { allowCheat = true } = opts;
  const project = memory?.project;
  if (!project || !project.origin) {
    say("Ich hab gerade noch kein aktives Haus zum Reparieren — sag 'bau ein Haus', dann starte ich!", true);
    return { repaired: 0, reason: "no_project" };
  }
  const origin = new Vec3(project.origin.x, project.origin.y, project.origin.z);
  const dist = Math.hypot(bot.entity.position.x - origin.x, bot.entity.position.z - origin.z);
  if (dist > 48) {
    say("Mein Haus ist leider viel zu weit weg zum Reparieren!", true);
    return { repaired: 0, reason: "too_far" };
  }

  if (!project.map) project.map = buildMentalMap(project.origin, 9);
  await exitHouseUsingMap(bot, project.map);

  const missing = [];
  const maxPh = Math.max(1, project.phase);
  for (let ph = 0; ph < maxPh; ph++) {
    const spec = generateArchitecturePhase(project.style, project.palette, ph);
    for (const item of spec.blocks) {
      const b = bot.blockAt(new Vec3(origin.x + item.dx, origin.y + item.dy, origin.z + item.dz));
      if (b && REPLACEABLE.has(b.name)) {
        missing.push(item);
      }
    }
  }

  if (!missing.length) {
    say("Ich hab alles anhand meines Bauplans geprüft — mein Haus hat keine Löcher!", true);
    return { repaired: 0, intact: true };
  }

  say(`Bauplan-Check: ${missing.length} fehlende Blöcke gefunden — ich repariere alle Löcher!`, true);
  if (allowCheat) {
    const needMap = new Map();
    for (const m of missing) needMap.set(m.block, (needMap.get(m.block) || 0) + 1);
    for (const [blk, cnt] of needMap.entries()) {
      const cur = bot.inventory.items().filter((i) => i.name === blk).reduce((s, i) => s + i.count, 0);
      if (cur < cnt) await cheatGive(bot, blk, Math.min(64, cnt - cur));
    }
  }

  let repaired = 0;
  missing.sort((a, b) => a.dy - b.dy || a.dx - b.dx || a.dz - b.dz);
  for (const item of missing) {
    if (!signal()) break;
    if (await placeAtFn(bot, [item.block], origin.x + item.dx, origin.y + item.dy, origin.z + item.dz)) {
      repaired++;
    }
  }
  await exitHouseUsingMap(bot, project.map);
  say(repaired ? `Repariert! ${repaired} Löcher sauber nach dem Bauplan geschlossen!` : "An die Löcher kam ich leider nicht ran.", true);
  return { repaired, checked: missing.length };
}

/**
 * 5-Axis Minecraft Architecture Rating System for Kids' Builds!
 * Evaluates a 17x15x17 volume around the player on:
 * 1. Form & Tiefe (depth/trim: stairs, slabs, pillars, fences)
 * 2. Farbpalette & Kontrast (material harmony: ideal 3-7 complementary materials)
 * 3. Licht & Fenster (lighting + glass)
 * 4. Innenausstattung (bed, chest, furnace, crafting table, door, carpet, bookshelves)
 * 5. Größe & Dach (scale + roof presence)
 */
export function rateBuild(bot, say, username) {
  const playerEnt = bot.players?.[username]?.entity;
  const center = (playerEnt?.position || bot.entity.position).floored();

  const materials = new Map();
  let totalBuildBlocks = 0;
  let depthBlocks = 0;
  let lights = 0;
  let windows = 0;
  const interiorFound = new Set();
  let minY = Infinity, maxY = -Infinity;

  for (let dx = -10; dx <= 10; dx++) {
    for (let dy = -3; dy <= 12; dy++) {
      for (let dz = -10; dz <= 10; dz++) {
        const b = bot.blockAt(center.offset(dx, dy, dz));
        if (!b || !isPlayerBuildBlock(b.name)) continue;
        totalBuildBlocks++;
        materials.set(b.name, (materials.get(b.name) || 0) + 1);
        if (dy < minY) minY = dy;
        if (dy > maxY) maxY = dy;

        const n = b.name;
        if (
          n.endsWith("_stairs") || n.endsWith("_slab") || n.endsWith("_fence") || n.endsWith("_wall") ||
          n.startsWith("stripped_") || n.endsWith("_log") || n.includes("pillar") ||
          n.includes("deepslate_brick") || n.includes("deepslate_tile") || n.includes("chiseled_")
        ) {
          depthBlocks++;
        }
        if (n === "torch" || n === "wall_torch" || n === "lantern" || n === "soul_lantern" || n === "glowstone" || n === "sea_lantern" || n === "shroomlight") {
          lights++;
        }
        if (n.includes("glass")) windows++;
        if (n.endsWith("_bed")) interiorFound.add("Bett");
        if (n === "chest" || n === "barrel") interiorFound.add("Truhe");
        if (n === "furnace" || n === "blast_furnace" || n === "smoker") interiorFound.add("Ofen");
        if (n === "crafting_table") interiorFound.add("Werkbank");
        if (n.endsWith("_door")) interiorFound.add("Tür");
        if (n.endsWith("_carpet")) interiorFound.add("Teppich");
        if (n === "bookshelf") interiorFound.add("Bücherregal");
      }
    }
  }

  if (totalBuildBlocks < 8) {
    say(`Ich seh hier bei dir noch kein fertiges Bauwerk (${totalBuildBlocks} Baublöcke), ${username} — stell dich direkt neben dein Haus!`, true);
    return { score: 0, totalBuildBlocks, reason: "no_build" };
  }

  const uniqueMats = materials.size;
  const height = maxY - minY + 1;

  // Axis 1: Depth & Shape (0..10)
  const depthRatio = depthBlocks / totalBuildBlocks;
  const depthScore = Math.min(10, Math.round(4 + depthRatio * 35));

  // Axis 2: Palette & Contrast (0..10) — sweet spot 3..8 materials
  let paletteScore = 6;
  if (uniqueMats >= 3 && uniqueMats <= 8) paletteScore = 10;
  else if (uniqueMats === 2 || (uniqueMats >= 9 && uniqueMats <= 12)) paletteScore = 8;
  else if (uniqueMats === 1) paletteScore = 5;
  else paletteScore = 6;

  // Axis 3: Lighting & Windows (0..10)
  const lightScore = Math.min(10, Math.round(3 + Math.min(4, lights) * 1.2 + Math.min(4, windows) * 0.7));

  // Axis 4: Interior (0..10)
  const interiorScore = Math.min(10, 3 + interiorFound.size * 1.5);

  // Axis 5: Scale & Height (0..10)
  const scaleScore = Math.min(10, Math.round(4 + Math.min(totalBuildBlocks / 40, 4) + (height >= 5 ? 2 : 0)));

  const finalScore = Math.round(((depthScore + paletteScore + lightScore + interiorScore + scaleScore) / 5) * 10) / 10;

  // Pick strongest praise + most helpful tip
  const praise = [];
  if (paletteScore >= 9) praise.push("super Farbpalette");
  if (depthScore >= 8) praise.push("coole Tiefe mit Treppen/Säulen");
  if (lightScore >= 8) praise.push("tolles Licht & Fenster");
  if (interiorFound.size >= 3) praise.push("gemütliche Einrichtung");
  if (!praise.length) praise.push("starker Grundbau");

  let tip = "Weiter so — bau gern noch ein Obergeschoss!";
  if (depthScore < 7) tip = "Tipp: Eckpfeiler, Treppen oder Zäune geben den Wänden noch mehr Tiefe!";
  else if (lights < 2) tip = "Tipp: Ein paar Laternen oder Fackeln machen es noch gemütlicher!";
  else if (windows < 2) tip = "Tipp: Mit Glasscheiben als Fenster wirkt es noch offener!";
  else if (interiorFound.size < 3) tip = "Tipp: Innen noch Bett, Truhe, Teppich & Bücherregale rein!";
  else if (uniqueMats < 3) tip = "Tipp: 2-3 passende Kontrastblöcke machen die Fassade noch edler!";

  const msg = `Architektur-Wertung für ${username}: ${finalScore}/10 Sterne! Stark: ${praise.slice(0, 2).join(" & ")}. ${tip}`;
  say(msg, true);

  return {
    score: finalScore,
    totalBuildBlocks,
    uniqueMats,
    height,
    depthScore,
    paletteScore,
    lightScore,
    interiorScore,
    scaleScore,
    interior: [...interiorFound],
    tip,
  };
}
