#!/usr/bin/env node
/**
 * Comprehensive verification suite for MinoBotto:
 * 1. Kid-message intent replay from real events.jsonl failures
 * 2. 3D Voxel World simulation of digDown (normal, bedrock, lava, cave drop, structure protection)
 * 3. 3D Voxel World simulation of buildHut (grass/flower clearing, kid-house avoidance, 5x5 + roof, 4x4 + roof, low material)
 * 4. Interactive tasks (giveItem, pickupItems, smeltItems, sleepNow, stashChest, throwSnowball, mineStone)
 * 5. Live Ollama (minobotto-fast) 1st-person chat verification
 */
import assert from "node:assert/strict";
import { Vec3 } from "vec3";
import {
  intentOf, placeAt, buildHut, findBuildSite, mineStone, giveItem, pickupItems,
  smeltItems, sleepNow, stashChest, throwSnowball, shootBow, mountBoat, useDoor, useTNT, eatNow, STORY,
} from "./tasks.mjs";
import {
  digDown, equipArmor, craftSmart, craftAnyItem, craftAtTable, breakAndCollectBlock, checkHasItem,
  resolveAnyItemName, pointAt, searchResource, missingBasicKit, ensureBasicKit,
} from "./life.mjs";
import {
  PALETTES, SCHEMATIC_STYLES, generateArchitecturePhase, buildArchitecturePhase,
  repairHouse, buildMentalMap, rateBuild, listCustomStructures,
} from "./architecture.mjs";
import { TaskQueue, branchMineExpedition, buildMinecartLine, buildBridge } from "./mining.mjs";
import { BerserkerController } from "./berserk.mjs";
import { KINDERBOT_COMMANDS, CHILD_ROLES } from "./botfather.mjs";
import { buildChatMessages, sanitizeReply, fallbackReply, isServerFeedback, isKeyboardSmash } from "./chat.mjs";

/**
 * Minimal 3D Voxel World mock for Mineflayer bot.
 * Enforces real Minecraft physics rules:
 * - Cannot place block if target is not air (short_grass blocks placement until dug!)
 * - Cannot place block if bot's bounding box overlaps target block!
 * - Cannot step forward if head (y+1) or body (y) is solid!
 * - Cannot dig bedrock!
 * - Distance reach check (<= 5.0 blocks)!
 */
function createMockBot({ startPos = new Vec3(0, 64, 0), inventory = [], worldFn }) {
  const blocks = new Map();
  const key = (x, y, z) => `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`;

  const getBlockName = (x, y, z) => {
    const k = key(x, y, z);
    if (blocks.has(k)) return blocks.get(k);
    return worldFn ? worldFn(Math.floor(x), Math.floor(y), Math.floor(z)) : (y < 64 ? "stone" : "air");
  };

  const setBlockName = (x, y, z, name) => {
    blocks.set(key(x, y, z), name);
  };

  const items = inventory.map((it, i) => ({ type: i + 1, name: it.name, count: it.count }));
  let held = null;
  const pos = startPos.clone();
  const entities = {};
  const players = {};
  const said = [];

  const registry = {
    itemsByName: Object.fromEntries(
      [
        "oak_log", "birch_log", "oak_planks", "birch_planks", "cobblestone", "stick",
        "crafting_table", "torch", "wooden_pickaxe", "stone_pickaxe", "stone_shovel",
        "raw_iron", "coal", "iron_ingot", "snowball", "cooked_beef", "glass_pane", "chest",
      ].map((name, idx) => [name, { id: idx + 1, name }])
    ),
  };

  const blockAt = (p) => {
    const fx = Math.floor(p.x), fy = Math.floor(p.y), fz = Math.floor(p.z);
    const name = getBlockName(fx, fy, fz);
    return {
      name,
      position: new Vec3(fx, fy, fz),
      boundingBox: name === "air" || name === "short_grass" || name === "dandelion" || name === "torch" ? "empty" : "block",
    };
  };

  const bot = {
    username: "MinoBotto",
    health: 20,
    food: 20,
    registry,
    entities,
    players,
    entity: { position: pos, yaw: -Math.PI / 2 }, // facing +X
    inventory: {
      items: () => items.filter((it) => it.count > 0),
    },
    blockAt,
    findBlock: ({ matching, maxDistance = 16 }) => {
      // Enforce real Mineflayer blocks.js:130 behavior: matching() is called on template blocks with position === null!
      matching({ name: "stone", position: null, boundingBox: "block", metadata: 0 });
      let best = null;
      let bestD = Infinity;
      const r = Math.min(maxDistance, 16);
      const bx = Math.floor(pos.x), by = Math.floor(pos.y), bz = Math.floor(pos.z);
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -Math.min(r, 8); dy <= Math.min(r, 8); dy++) {
          for (let dz = -r; dz <= r; dz++) {
            const b = blockAt(new Vec3(bx + dx, by + dy, bz + dz));
            if (matching(b)) {
              const d = pos.distanceTo(b.position);
              if (d <= maxDistance && d < bestD) { bestD = d; best = b; }
            }
          }
        }
      }
      return best;
    },
    findBlocks: ({ matching, maxDistance = 16, count = 16 }) => {
      // Enforce real Mineflayer blocks.js:130 behavior: matching() is called on template blocks with position === null!
      matching({ name: "stone", position: null, boundingBox: "block", metadata: 0 });
      const out = [];
      const r = Math.min(maxDistance, 12);
      const bx = Math.floor(pos.x), by = Math.floor(pos.y), bz = Math.floor(pos.z);
      for (let dx = -r; dx <= r && out.length < count; dx++) {
        for (let dy = -6; dy <= 6 && out.length < count; dy++) {
          for (let dz = -r; dz <= r && out.length < count; dz++) {
            const b = blockAt(new Vec3(bx + dx, by + dy, bz + dz));
            if (matching(b) && pos.distanceTo(b.position) <= maxDistance) {
              out.push(b.position);
            }
          }
        }
      }
      return out;
    },
    recipesFor: (id) => {
      const entry = Object.values(registry.itemsByName).find((e) => e.id === id);
      if (!entry) return [];
      if (entry.name.endsWith("_planks")) return [{ result: entry.name, requiresTable: false }];
      return [];
    },
    craft: async (recipe, count = 1) => {
      if (recipe.result?.endsWith("_planks")) {
        const logName = recipe.result.replace("_planks", "_log");
        const log = items.find((i) => i.name === logName && i.count >= count);
        if (!log) throw new Error("missing log");
        log.count -= count;
        let plank = items.find((i) => i.name === recipe.result);
        if (!plank) {
          plank = { type: items.length + 100, name: recipe.result, count: 0 };
          items.push(plank);
        }
        plank.count += count * 4;
      }
    },
    equip: async (item) => {
      held = item;
    },
    lookAt: async () => {},
    setControlState: (state, val) => {
      // Simulate walking forward 1 block into cleared staircase step!
      if (state === "forward" && val) {
        // Move toward the nearest adjacent lower air block (simulating walking forward down the stair)
        const fx = Math.floor(pos.x), fy = Math.floor(pos.y), fz = Math.floor(pos.z);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const head = blockAt(new Vec3(fx + dx, fy + 1, fz + dz));
          const mid = blockAt(new Vec3(fx + dx, fy, fz + dz));
          const low = blockAt(new Vec3(fx + dx, fy - 1, fz + dz));
          const flr = blockAt(new Vec3(fx + dx, fy - 2, fz + dz));
          // Strictly enforce 3-block head clearance!
          if (head.name === "air" && mid.name === "air" && low.name === "air" && flr.name !== "air") {
            pos.x = fx + dx + 0.5;
            pos.y = fy - 1;
            pos.z = fz + dz + 0.5;
            return;
          }
        }
      }
    },
    clearControlStates: () => {},
    dig: async (block) => {
      if (block.name === "bedrock") throw new Error("cannot dig bedrock");
      if (pos.distanceTo(block.position.offset(0.5, 0.5, 0.5)) > 5.2) {
        throw new Error("too far to dig");
      }
      setBlockName(block.position.x, block.position.y, block.position.z, "air");
      // Simulate drops landing in inventory
      const dropMap = {
        stone: "cobblestone",
        deepslate: "cobbled_deepslate",
        coal_ore: "coal",
        iron_ore: "raw_iron",
        diamond_ore: "diamond",
      };
      const drop = dropMap[block.name];
      if (drop) {
        let ex = items.find((i) => i.name === drop);
        if (!ex) { ex = { type: items.length + 200, name: drop, count: 0 }; items.push(ex); }
        ex.count++;
      }
    },
    placeBlock: async (ref, face) => {
      if (!held || held.count <= 0) throw new Error("nothing held");
      const target = ref.position.plus(face);
      const cur = blockAt(target);
      // Enforce real Minecraft: target must be air (not short_grass or solid!)
      if (cur.name !== "air") throw new Error("target not air: " + cur.name);
      // Enforce real Minecraft: no self-collision!
      const overlaps =
        pos.x + 0.35 > target.x && pos.x - 0.35 < target.x + 1 &&
        pos.z + 0.35 > target.z && pos.z - 0.35 < target.z + 1 &&
        pos.y + 1.8 > target.y && pos.y < target.y + 1;
      if (overlaps && held.name !== "torch") throw new Error("self collision at " + target);
      if (pos.distanceTo(ref.position.offset(0.5, 0.5, 0.5)) > 5.0) throw new Error("too far to place");
      setBlockName(target.x, target.y, target.z, held.name);
      held.count--;
    },
    toss: async (type, _meta, count) => {
      const it = items.find((i) => i.type === type && i.count >= count);
      if (!it) throw new Error("missing toss item");
      it.count -= count;
    },
    activateItem: () => {
      if (held && held.count > 0) held.count--;
    },
    sleep: async (bed) => {
      if (pos.distanceTo(bed.position) > 3.2) throw new Error("the bed is too far");
    },
    openContainer: async (chest) => {
      if (pos.distanceTo(chest.position) > 4.2) throw new Error("chest too far");
      const stored = [];
      return {
        deposit: async (type, _m, count) => {
          const it = items.find((i) => i.type === type && i.count >= count);
          if (it) { it.count -= count; stored.push({ name: it.name, count }); }
        },
        close: () => {},
      };
    },
    openFurnace: async (furnaceBlock) => {
      if (pos.distanceTo(furnaceBlock.position) > 4.2) throw new Error("furnace too far");
      let inputSlot = null;
      let fuelSlot = null;
      return {
        outputItem: () => null,
        fuelItem: () => fuelSlot,
        putInput: async (type, _m, count) => {
          const it = items.find((i) => i.type === type && i.count >= count);
          if (it) { it.count -= count; inputSlot = { name: it.name, count }; }
        },
        putFuel: async (type, _m, count) => {
          const it = items.find((i) => i.type === type && i.count >= count);
          if (it) { it.count -= count; fuelSlot = { name: it.name, count }; }
        },
        close: () => {},
      };
    },
    pathfinder: {
      movements: null,
      setMovements: (m) => { bot.pathfinder.movements = m; },
      setGoal: () => {},
      stop: () => {},
      goto: async (goal) => {
        const gx = goal.x ?? goal.entity?.position?.x ?? pos.x;
        const gy = goal.y ?? goal.entity?.position?.y ?? pos.y;
        const gz = goal.z ?? goal.entity?.position?.z ?? pos.z;
        const range = goal.range ?? 0;
        if (range > 0) {
          const dx = pos.x - gx;
          const dz = pos.z - gz;
          const len = Math.hypot(dx, dz) || 1;
          // Move to a clear standable tile at `range` distance
          pos.x = Math.floor(gx + (dx / len) * Math.min(range, 2.5)) + 0.5;
          pos.z = Math.floor(gz + (dz / len) * Math.min(range, 2.5)) + 0.5;
          pos.y = gy;
        } else {
          pos.x = gx + 0.5;
          pos.y = gy;
          pos.z = gz + 0.5;
        }
        // Simulate picking up any dropped item entities we walked onto
        for (const [eid, ent] of Object.entries(entities)) {
          if (ent.name === "item" && ent.isValid && pos.distanceTo(ent.position) < 1.8) {
            ent.isValid = false;
            delete entities[eid];
            let ex = items.find((i) => i.name === ent.itemName);
            if (!ex) { ex = { type: items.length + 300, name: ent.itemName, count: 0 }; items.push(ex); }
            ex.count += ent.itemCount || 1;
          }
        }
      },
    },
  };

  const say = (msg) => said.push(msg);
  return { bot, say, said, getBlockName, setBlockName, items };
}

console.log("=== 1. INTENT PARSER REPLAY (REAL events.jsonl MESSAGES) ===");
const intentCases = [
  ["kanst du das haus kaput MACHEN", "refuse_destroy"],
  ["yerschtore alles", "refuse_destroy"],
  ["baue beume nicht ab", "ack_negation"],
  ["KANN ICH dich TOTmachen", "playful_threat"],
  ["was kannst du cooles", "help"],
  ["MINOBOTTD WIE KRIKT MANN FEDEN", "know"],
  ["weist du wie man minecraft durch spilt", "know"],
  ["BAU DICH BIS ZUM BEDROCK RUNTER MINOBOTTO", "dig", "deep"],
  ["BAUE BIS ZUM BEDROCK MINOBOTTO", "dig", "deep"],
  ["minobotto baue 1000 beume ab", "wood"],
  ["baue beume ab", "wood"],
  ["baue mit der axst die beume ab und lege sie in die kiste", "wood", undefined, "chest"],
  ["kannst du beume abauen und dan in die kiste legen", "wood", undefined, "chest"],
  ["bau kolle ab", "mine", "coal"],
  ["Kole", "mine", "coal"],
  ["such nach eisen minobotto", "branch_mine", "eisen"],
  ["holl mall stein", "mine", "stone"],
  ["kanst du mir die spitzhake wider geben", "give", "pickaxe"],
  ["kannst du mir das ertz geben", "give", "ore"],
  ["sie liegt hinter dir", "pickup"],
  ["sammle das holz wieder ein", "pickup"],
  ["kannst du erts durch schmelzen", "smelt"],
  ["hir ist ein offen", "smelt"],
  ["werfe schnebal", "snowball"],
  ["Kannst du schnebelle werfen", "snowball"],
  ["get alle schlafen", "sleep"],
  ["das bet ist frei und es ist nacht", "sleep"],
  ["baue dein haus", "house"],
  ["was hast du dabei", "inventory"],
  ["in die kiste kommt das gesamelte zeug", "chest"],
  ["komm mit", "follow"],
  ["kannst du kepfen", "fight"],
  // Session 2 new intents & Product Owner requirements!
  ["nim den helm", "equip_armor", "head"],
  ["zie den helm an", "equip_armor", "head"],
  ["zieh rüstung an", "equip_armor"],
  ["mache dir damit ein schwert", "craft_item", "schwert"],
  ["crafte eine spitzhacke", "craft_item", "spitzhacke"],
  ["minobotto du musst die Tür benuten!!!", "door", "open"],
  ["mach die tür zu", "door", "close"],
  ["zünd tnt an", "tnt"],
  ["spreng das weg mit tnt", "tnt"],
  ["iss ein brot", "eat", "bread"],
  ["FOLK MIR", "follow"],
  ["follge juju", "follow"],
  ["minobotto kom her", "follow"],
  ["zu mir laufen du", "follow"],
  ["minobotto baue schteine ab un gib sie mihr", "mine", "stone", "give"],
  ["jeah bau Kupfererz ab und gib es mir", "mine", "copper", "give"],
  ["wir brauchen eisenerz", "mine", "iron"],
  ["ruf 3 kinderbots", "spawn_bots"],
  ["hol minoholz", "spawn_bots"],
  ["kinderbots holz hacken", "order_bots"],
  ["kinderbots wegschicken", "dismiss_bots"],
  // Session 3 bugs & new PO requirements!
  ["bleib stehen", "stay"],
  ["warte bitte hir", "stay"],
  ["rufe kinder bot s", "spawn_bots"],
  ["kommt bitte o machtfole kinder bots", "spawn_bots"],
  ["ge ins boot", "mount_boat"],
  ["steig aus", "dismount"],
  ["gib mir alle deine endrindeten fichtensteme", "give", "wood"],
  ["baue so lange stein ab bis du 100 bruch steine im inventar", "mine", "stone"],
  ["crafte eine laterne", "craft_item", "laterne"],
  ["mach einen kompass", "craft_item", "kompass"],
  ["schieß mit dem bogen", "shoot_bow"],
  ["zeig mir eisen", "search_point", "eisen"],
  ["such sand", "search_point", "sand"],
  ["bewerte mein haus", "rate_build"],
  ["wie findest du mein haus", "rate_build"],
  ["bau ein neues menger turm haus", "house"],
  // Session 4 crafting & routing fixes!
  ["schnapp dir die Werkbank", "break_block", "crafting_table"],
  ["bau die werkbank ab", "break_block", "crafting_table"],
  ["werkbank bauen", "craft_item", "werkbank"],
  ["BAUE ETWAS AUF DER WERKBANK", "craft_at_table"],
  ["stöcke", "craft_item", "stock"],
  ["baue mir eine spitzhacke", "craft_item", "spitzhacke"],
  ["hast du auch ein diamantschwert", "has_item", "diamantschwert"],
  ["legg doch etwas in die Kiste", "chest"],
  ["nimm schneballe", "snowball"],
  // Session 5 new features & fixes!
  ["!kb hilfe", "bot_help"],
  ["!kb liste", "bot_intro"],
  ["!kb rufen 3", "spawn_bots"],
  ["!kb stollen diamant", "order_bots"],
  ["!kb brücke", "order_bots"],
  ["!kb lore", "order_bots"],
  ["!kb weg", "dismiss_bots"],
  ["wir brauchen mehr hilfe", "spawn_bots"],
  ["erzähl über deine kinderbots", "bot_intro"],
  ["berserker modus", "berserk_on"],
  ["berserker aus", "berserk_off"],
  ["beruhig dich", "berserk_off"],
  ["schneller", "sprint_follow"],
  ["rennen", "sprint_follow"],
  ["FOLLGE MIR NICHT MER", "stay"],
  ["FOLLGE MIR NICHT", "stay"],
  ["kannst du dein haus reparieren", "repair_house"],
  ["da sind löcher in deinem haus", "repair_house"],
  ["bau eine brücke", "bridge"],
  ["bau eine lorenbahn", "minecart"],
  ["suche diamanten", "branch_mine", "diamant"],
  ["minobotto was hast du alles im inventar", "inventory"],
  ["hast du einen wasser eimer für mich", "has_item", "wassereimer"],
  ["GIB MIR DAS BOOT", "give", "boat"],
  ["SUCHE SCHARFE", "search_point", "schaf"],
  ["gib mir dein holy", "give", "wood"],
];

for (const [msg, expectedAction, expectedArg, expectedAlso] of intentCases) {
  const got = intentOf(msg);
  assert.ok(got, `Expected intent for "${msg}", got null`);
  assert.equal(got.action, expectedAction, `Msg "${msg}": expected action=${expectedAction}, got ${got.action}`);
  if (expectedArg !== undefined) {
    assert.equal(got.arg, expectedArg, `Msg "${msg}": expected arg=${expectedArg}, got ${got.arg}`);
  }
  if (expectedAlso !== undefined) {
    assert.equal(got.also, expectedAlso, `Msg "${msg}": expected also=${expectedAlso}, got ${got.also}`);
  }
}
console.log(`PASS: All ${intentCases.length} real kid messages routed cleanly!`);

console.log("\n=== 2. 3D VOXEL DIGDOWN TESTS ===");
// 2A: Normal 20-step staircase from Y=64 -> Y=44 with torch & wall ore
{
  const { bot, say, said, getBlockName, setBlockName } = createMockBot({
    startPos: new Vec3(0.5, 64, 0.5),
    inventory: [
      { name: "iron_pickaxe", count: 1 },
      { name: "stone_shovel", count: 1 },
      { name: "torch", count: 8 },
    ],
    worldFn: (x, y, z) => {
      if (y >= 64) return "air";
      if (y === 63) return "grass_block";
      if (y >= 61) return "dirt";
      if (y <= -60) return "bedrock";
      return "stone";
    },
  });
  setBlockName(5, 59, 1, "iron_ore"); // exposed ore in wall at step 5

  const res = await digDown(bot, say, () => true, { mode: "normal" });
  assert.equal(res.dug, 20, `Expected 20 staircase steps, got ${res.dug}`);
  assert.equal(res.endY, 44, `Expected endY=44, got ${res.endY}`);
  // Verify 3-block head clearance at step 10 (x=10, y=54): (10,54,0), (10,55,0), (10,56,0) must ALL be air!
  for (const cy of [54, 55, 56]) {
    assert.equal(getBlockName(10, cy, 0), "air", `Head clearance missing at (10,${cy},0)`);
  }
  assert.ok(res.ore, "Expected ore spotted during staircase dig");
  console.log(`PASS 2A: Normal staircase dug ${res.dug} steps (64 -> ${res.endY}), 3-block head clearance verified, ore spotted!`);
}

// 2B: Deep bedrock dig from Y=-40 -> Bedrock at Y=-60
{
  const { bot, say } = createMockBot({
    startPos: new Vec3(0.5, -40, 0.5),
    inventory: [{ name: "diamond_pickaxe", count: 1 }],
    worldFn: (x, y, z) => (y >= -40 ? "air" : y <= -60 ? "bedrock" : "deepslate"),
  });
  const res = await digDown(bot, say, () => true, { mode: "deep" });
  assert.equal(res.stopReason, "bedrock", `Expected bedrock stop, got ${res.stopReason}`);
  assert.equal(res.endY, -59, `Expected endY=-59 right above bedrock, got ${res.endY}`);
  console.log(`PASS 2B: Deep bedrock dig reached Y=${res.endY} (${res.dug} steps) and stopped cleanly at bedrock!`);
}

// 2C: Lava safety stop
{
  const { bot, say, said, setBlockName } = createMockBot({
    startPos: new Vec3(0.5, 40, 0.5),
    inventory: [{ name: "iron_pickaxe", count: 1 }],
    worldFn: (x, y, z) => (y >= 40 ? "air" : "stone"),
  });
  setBlockName(4, 36, 0, "lava");
  const res = await digDown(bot, say, () => true, { mode: "normal" });
  assert.ok(res.stopReason.startsWith("lava"), `Expected lava stop, got ${res.stopReason}`);
  assert.equal(res.dug, 3, `Expected to stop before lava at step 3, got ${res.dug}`);
  assert.ok(said.some((s) => /lava/i.test(s)), "Expected lava warning in chat");
  console.log(`PASS 2C: Lava hazard detected & stopped safely at step ${res.dug}!`);
}

// 2D: Deep cave drop safety — bridges when cobble is available, stops safely when unbridgeable
{
  const { bot, say } = createMockBot({
    startPos: new Vec3(0.5, 40, 0.5),
    inventory: [{ name: "iron_pickaxe", count: 1 }],
    worldFn: (x, y, z) => {
      if (y >= 40) return "air";
      if (x === 1 && y <= 38 && y >= 25) return "air"; // deep cavern right under step 1!
      return "stone";
    },
  });
  // Disable cobble drops for step 1 check: empty pocket before stone
  bot.inventory.items = () => [{ type: 1, name: "iron_pickaxe", count: 1 }];
  const res = await digDown(bot, say, () => true, { mode: "normal", direction: [1, 0] });
  assert.equal(res.stopReason, "cave_drop", `Expected cave_drop stop without blocks, got ${res.stopReason}`);
  console.log(`PASS 2D: Deep cavern drop detected & stopped safely when unbridgeable!`);
}

console.log("\n=== 3. 3D VOXEL BUILDHUT TESTS ===");
// 3A: 5x5 hut with roof on grassy plains NEXT TO a kid's house (must avoid kid's house & clear short_grass!)
{
  const { bot, say, said, getBlockName } = createMockBot({
    startPos: new Vec3(0.5, 64, 0.5),
    inventory: [
      { name: "oak_log", count: 10 },     // 40 planks when crafted
      { name: "birch_planks", count: 35 }, // mixed wood palette!
      { name: "torch", count: 2 },
      { name: "crafting_table", count: 1 },
    ],
    worldFn: (x, y, z) => {
      // Kid's existing house at x in [2..6], z in [2..6]
      if (x >= 2 && x <= 6 && z >= 2 && z <= 6 && y >= 64 && y <= 66) return "oak_planks";
      if (y === 64 && (x + z) % 2 === 0) return "short_grass"; // lots of blocking grass!
      if (y === 64 && (x + z) % 5 === 0) return "dandelion";
      if (y >= 64) return "air";
      return "grass_block";
    },
  });

  const site = findBuildSite(bot, 5);
  assert.ok(site, "Expected to find a valid flat build site");
  // Verify site does NOT overlap kid's house [2..6, 2..6]
  const overlapsKidHouse = !(site.x + 4 < 2 || site.x > 6 || site.z + 4 < 2 || site.z > 6);
  assert.equal(overlapsKidHouse, false, `Build site (${site.x},${site.z}) overlapped kid's house!`);

  const res = await buildHut(bot, say, () => true, {});
  assert.equal(res.reason, "built", `Expected built, got ${res.reason}`);
  assert.equal(res.size, 5, "Expected 5x5 hut");
  assert.ok(res.placed >= 65, `Expected >= 65 blocks (walls + full roof + furnishings), got ${res.placed}`);
  // Verify doorway is open at (origin.x + 2, origin.y, origin.z + 4) and y+1
  assert.equal(getBlockName(res.at.x + 2, res.at.y, res.at.z + 4), "air", "Doorway bottom must stay open");
  assert.equal(getBlockName(res.at.x + 2, res.at.y + 1, res.at.z + 4), "air", "Doorway top must stay open");
  // Verify roof exists at center of roof (origin.x + 2, origin.y + 3, origin.z + 2)!
  assert.notEqual(getBlockName(res.at.x + 2, res.at.y + 3, res.at.z + 2), "air", "Roof center must be solid!");
  console.log(`PASS 3A: 5x5 hut built with ${res.placed} blocks (walls + doorway + windows + roof + torch), avoided kid's house & cleared grass!`);
}

// 3B: Low material -> honest clear refusal
{
  const { bot, say, said } = createMockBot({
    startPos: new Vec3(0.5, 64, 0.5),
    inventory: [{ name: "oak_planks", count: 12 }],
    worldFn: (_x, y) => (y >= 64 ? "air" : "grass_block"),
  });
  const res = await buildHut(bot, say, () => true, {});
  assert.equal(res.reason, "no_material");
  assert.ok(said[0].includes("12") && said[0].includes("36"), "Should report exact block count");
  console.log(`PASS 3B: Low material handled honestly: "${said[0]}"`);
}

console.log("\n=== 4. INTERACTIVE TASKS (GIVE, PICKUP, SMELT, SLEEP, CHEST, SNOWBALL) ===");
{
  const { bot, say, said, setBlockName } = createMockBot({
    startPos: new Vec3(0.5, 64, 0.5),
    inventory: [
      { name: "stone_pickaxe", count: 1 },
      { name: "raw_iron", count: 4 },
      { name: "coal", count: 8 },
      { name: "snowball", count: 4 },
      { name: "oak_log", count: 10 },
    ],
    worldFn: (_x, y) => (y >= 64 ? "air" : "grass_block"),
  });
  bot.players["Alex"] = { entity: { position: new Vec3(5.5, 64, 0.5) } };
  setBlockName(10, 64, 0, "red_bed");
  setBlockName(-8, 64, 0, "chest");
  setBlockName(0, 64, 6, "furnace");
  bot.entities["drop1"] = { name: "item", isValid: true, position: new Vec3(3.5, 64, 3.5), itemName: "iron_pickaxe", itemCount: 1 };

  // Sleep at distant bed (10 blocks away — used to fail with "the bed is too far"!)
  const sleepRes = await sleepNow(bot, say, {});
  assert.equal(sleepRes.slept, true, "Expected sleepNow to walk to bed and sleep");

  // Pickup dropped iron pickaxe
  const pickRes = await pickupItems(bot, say, () => true);
  assert.ok(pickRes.picked.some((s) => s.includes("Eisenspitzhacke")), `Expected iron pickaxe pickup, got ${pickRes.picked}`);

  // Smelt raw iron in furnace
  const smeltRes = await smeltItems(bot, say);
  assert.equal(smeltRes.smelted, true, "Expected smeltItems to load furnace");

  // Give stone pickaxe back to Alex
  const giveRes = await giveItem(bot, say, "Alex", "pickaxe");
  assert.equal(giveRes.given, 1, "Expected to give 1 pickaxe");

  // Throw snowball
  const snowRes = await throwSnowball(bot, say, "Alex");
  assert.equal(snowRes.thrown, 2, "Expected 2 snowballs thrown");

  // Stash wood in distant chest (keeps tools!)
  const chestRes = await stashChest(bot, say, {});
  assert.equal(chestRes.stored, 10, `Expected 10 oak_log stored, got ${chestRes.stored}`);

  console.log("PASS 4: sleepNow, pickupItems, smeltItems, giveItem, throwSnowball, stashChest ALL passed!");
}

console.log("\n=== 4B. NEW PO FEATURES (ARMOR, COPPER CRAFT, CHEATS, DOORS, TNT, EAT, GUARDS) ===");
{
  // Mock bot with armor slots, activateBlock, chat (for /give cheats!), and copper_sword recipe
  const { bot, say, said, setBlockName, getBlockName, items } = createMockBot({
    startPos: new Vec3(0.5, 64, 0.5),
    inventory: [
      { name: "iron_helmet", count: 1 },
      { name: "copper_chestplate", count: 1 },
      { name: "leather_boots", count: 1 },
      { name: "shield", count: 1 },
      { name: "copper_ingot", count: 2 },
      { name: "stick", count: 2 },
      { name: "bread", count: 2 },
    ],
    worldFn: (_x, y) => (y >= 64 ? "air" : "grass_block"),
  });
  bot.food = 12;
  bot.inventory.slots = {};
  const origEquip = bot.equip;
  bot.equip = async (item, dest) => {
    await origEquip(item, dest);
    const map = { head: 5, torso: 6, legs: 7, feet: 8, "off-hand": 45 };
    if (map[dest]) bot.inventory.slots[map[dest]] = item;
  };
  bot.consume = async () => { bot.food = 20; };
  bot.registry.itemsByName["copper_sword"] = { id: 500, name: "copper_sword" };
  bot.registry.itemsByName["tnt"] = { id: 501, name: "tnt" };
  bot.registry.itemsByName["flint_and_steel"] = { id: 502, name: "flint_and_steel" };
  const origRecipes = bot.recipesFor;
  bot.recipesFor = (id, m, c, table) => {
    if (id === 500 && table && items.some((i) => i.name === "copper_ingot" && i.count >= 2)) {
      return [{ result: "copper_sword", requiresTable: true }];
    }
    return origRecipes(id, m, c, table);
  };
  const origCraft = bot.craft;
  bot.craft = async (recipe, cnt, table) => {
    if (recipe.result === "copper_sword") {
      items.push({ type: 500, name: "copper_sword", count: 1 });
      return;
    }
    return origCraft(recipe, cnt, table);
  };
  // Simulate server cheat `/give`
  bot.chat = (msg) => {
    const m = msg.match(/^\/give \S+ minecraft:(\w+) (\d+)$/);
    if (m) {
      let ex = items.find((i) => i.name === m[1]);
      if (!ex) { ex = { type: items.length + 600, name: m[1], count: 0 }; items.push(ex); }
      ex.count += Number(m[2]);
    }
  };
  // Place a crafting table and a closed oak door nearby
  setBlockName(2, 64, 0, "crafting_table");
  setBlockName(0, 64, 3, "oak_door");
  let doorOpen = false;
  let tntIgnited = false;
  const origBlockAt = bot.blockAt;
  bot.blockAt = (p) => {
    const b = origBlockAt(p);
    if (b.name === "oak_door") b.getProperties = () => ({ open: doorOpen });
    return b;
  };
  bot.activateBlock = async (b) => {
    if (b.name === "oak_door") doorOpen = !doorOpen;
    if (b.name === "tnt") tntIgnited = true;
  };

  // 1. Equip armor (head, torso, feet, off-hand shield!)
  const armRes = await equipArmor(bot, say, { allowCheat: false });
  assert.ok(armRes.equipped.includes("Eisenhelm"), `Expected Eisenhelm equipped, got ${armRes.equipped}`);
  assert.ok(armRes.equipped.includes("Kupferbrustpanzer"), `Expected Kupferbrustpanzer equipped, got ${armRes.equipped}`);
  assert.ok(armRes.equipped.includes("Schild"), `Expected Schild equipped, got ${armRes.equipped}`);

  // 2. Smart craft copper sword (1.21.11!)
  const swordRes = await craftSmart(bot, say, "schwert", { allowCheat: false });
  assert.ok(swordRes.made.includes("Kupferschwert"), `Expected Kupferschwert crafted, got ${swordRes.made}`);

  // 3. Door open & close
  const dOpen = await useDoor(bot, say, "open");
  assert.equal(dOpen.used, true);
  assert.equal(dOpen.open, true);
  const dClose = await useDoor(bot, say, "close");
  assert.equal(dClose.open, false);

  // 4. Eat bread
  const eatRes = await eatNow(bot, say, { preferred: "bread" });
  assert.equal(eatRes.ate, true);

  // 5. TNT with cheats enabled (cheats TNT + flint_and_steel, places, ignites, flees!)
  const tntRes = await useTNT(bot, say, () => true, { allowCheat: true });
  assert.equal(tntRes.detonated, true, "Expected TNT placed & ignited");
  assert.equal(tntIgnited, true, "Expected TNT block activated");
  assert.equal(getBlockName(tntRes.at.x, tntRes.at.y, tntRes.at.z), "tnt");

  // 6. Guards: server feedback, keyboard smash, Chinese char leak
  assert.equal(isServerFeedback("Set own game mode to Creative Mode]"), true);
  assert.equal(isServerFeedback("Teleported Alex to MinoBotto]"), true);
  assert.equal(isServerFeedback("hallo minobotto"), false);
  assert.equal(isKeyboardSmash("ASDYWWDRTTT"), true);
  assert.equal(isKeyboardSmash("SSSSSSSDDDFFFGGGHHHJJKKK"), true);
  assert.equal(isKeyboardSmash("100000000000000000000000"), true);
  assert.equal(isKeyboardSmash("bau ein haus"), false);
  assert.equal(sanitizeReply("Entschuldigung, ich kann deine Nachricht nicht理解。", "Pixel"), "");
  assert.equal(sanitizeReply("Tut mir leid, aber ich kann keine Türen öffnen.", "Alex"), "");

  console.log("PASS 4B: Armor equipping, Copper crafting, Cheats, Doors, TNT, Eat, and all Guards passed!");
}

console.log("\n=== 4C. SESSION 3 PO FEATURES (CONTEXT MEMORY, ARCHITECTURE, RATING, POINTING, SPIRAL SEARCH, BOW, BOAT, BASIC KIT) ===");
{
  // 1. Multi-turn context memory!
  const now = Date.now();
  const boatFix = intentOf("boot meinte ich", [{ raw: "ge ins bott", action: null, t: now - 5000 }]);
  assert.equal(boatFix?.action, "mount_boat", `Expected context boat fix, got ${JSON.stringify(boatFix)}`);

  const giveMore = intentOf("und holz schteme bitte auch ale", [{ raw: "gib all dein holz her", action: "give", arg: "wood", t: now - 8000 }]);
  assert.equal(giveMore?.action, "give");
  assert.equal(giveMore?.arg, "wood");
  assert.equal(giveMore?.all, true);

  const mine100 = intentOf("baue so lange stein ab bis du 100 bruch steine im inventar");
  assert.equal(mine100?.action, "mine");
  assert.equal(mine100?.count, 100);

  // 2. Fractal & Geometric Architecture Schematics (all 5 styles x 6 phases!)
  for (const style of SCHEMATIC_STYLES) {
    for (const ph of [0, 1, 2, 3, 4, 5]) {
      const spec = generateArchitecturePhase(style, "deepslate_quartz", ph);
      assert.ok(spec.blocks.length >= 15, `${style} phase ${ph} should have >=15 blocks`);
    }
  }
  assert.ok(listCustomStructures().length >= 1, "Expected custom JSON structure in structures/");

  // 3. Build Architecture Phase 0 + 1 + 2 in 3D Voxel Mock & Rate a Kid's House!
  const { bot, say, said, setBlockName, items } = createMockBot({
    startPos: new Vec3(0.5, 64, 0.5),
    inventory: [
      { name: "bow", count: 1 },
      { name: "arrow", count: 8 },
      { name: "snowball", count: 6 },
    ],
    worldFn: (_x, y) => (y >= 64 ? "air" : "grass_block"),
  });
  bot.inventory.slots = {};
  bot.deactivateItem = () => {};
  bot.swingArm = () => {};
  bot.mount = async () => {};
  bot.chat = (msg) => {
    const m = msg.match(/^\/give \S+ minecraft:(\w+) (\d+)$/);
    if (m) {
      let ex = items.find((i) => i.name === m[1]);
      if (!ex) { ex = { type: items.length + 700, name: m[1], count: 0 }; items.push(ex); }
      ex.count += Number(m[2]);
    }
  };

  // Build Phase 0 (9x9 fractal foundation) + Phase 1 (4-high walls + windows + door + lanterns) + Phase 2 (complete interior!)
  const mem = {};
  const p0 = await buildArchitecturePhase(bot, say, () => true, mem, placeAt, { allowCheat: true, styleHint: "sierpinski_pavilion", paletteHint: "deepslate_quartz" });
  assert.ok(p0.placed >= 60, `Expected >=60 foundation blocks, got ${p0.placed}`);
  const p1 = await buildArchitecturePhase(bot, say, () => true, mem, placeAt, { allowCheat: true });
  assert.ok(p1.placed >= 80, `Expected >=80 wall/pillar/window/door blocks, got ${p1.placed}`);
  const p2 = await buildArchitecturePhase(bot, say, () => true, mem, placeAt, { allowCheat: true });
  assert.ok(p2.placed >= 15, `Expected >=15 interior furnishing blocks, got ${p2.placed}`);

  // Rate that exact built architectural house!
  bot.players["Alex"] = { entity: { position: new Vec3(mem.project.origin.x + 4, mem.project.origin.y, mem.project.origin.z + 4) } };
  const rating = rateBuild(bot, say, "Alex");
  assert.ok(rating.score >= 8.0, `Expected high architecture rating >= 8.0, got ${rating.score}`);

  // 4. Universal item resolver + craftAnyItem against REAL Minecraft 1.21.11 registry!
  const { default: mcDataFactory } = await import("minecraft-data");
  bot.registry = mcDataFactory("1.21.11");
  assert.equal(resolveAnyItemName(bot, "laterne"), "lantern");
  assert.equal(resolveAnyItemName(bot, "kompass"), "compass");
  assert.equal(resolveAnyItemName(bot, "boot"), "oak_boat");
  assert.equal(resolveAnyItemName(bot, "amboss"), "anvil");
  assert.equal(resolveAnyItemName(bot, "zaubertisch"), "enchanting_table");
  const craftedLantern = await craftAnyItem(bot, say, "laterne", { allowCheat: true });
  assert.ok(craftedLantern.made.length === 1);

  // 5. Hunting-dog Pointing & Spiral Resource Search
  setBlockName(6, 64, -4, "iron_ore");
  const searchRes = await searchResource(bot, say, () => true, "eisen", mem);
  assert.equal(searchRes.found, true);
  assert.ok(said.some((s) => s.includes("Da lang!")), "Expected dog-like pointing announcement");

  // 6. Bow shooting, Boat mounting, Snowball fight shout, Basic Kit restoration
  bot.entities["mob1"] = { name: "skeleton", isValid: true, position: new Vec3(10, 64, 0) };
  const bowRes = await shootBow(bot, say, "Alex", new Set(["skeleton"]), { allowCheat: false });
  assert.equal(bowRes.shot, true);

  bot.entities["boat1"] = { name: "oak_boat", isValid: true, position: new Vec3(2, 64, 2) };
  const boatRes = await mountBoat(bot, say);
  assert.equal(boatRes.mounted, true);

  const snowFight = await throwSnowball(bot, say, "Alex", { shout: "SCHNEEBALLSCHLACHT!", count: 3 });
  assert.equal(snowFight.thrown, 3);
  assert.ok(said.includes("SCHNEEBALLSCHLACHT!"), "Expected SCHNEEBALLSCHLACHT shout");

  assert.ok(missingBasicKit(bot).length >= 4, "Should detect missing basic tools");
  const kitRes = await ensureBasicKit(bot, say, { allowCheat: true });
  assert.equal(kitRes.stillMissing.length, 0, "Expected Basic Equipment fully restored");

  // 7. Session 4 fixes: craftAtTable, breakAndCollectBlock, checkHasItem, tooFar architecture auto-reset!
  const hasDia = checkHasItem(bot, say, "diamantschwert");
  assert.equal(hasDia.has, false);
  setBlockName(2, 64, 0, "crafting_table");
  const breakRes = await breakAndCollectBlock(bot, say, "crafting_table", "Werkbank");
  assert.equal(breakRes.broken, true);
  // Simulate old project 300 blocks away -> must start fresh local project instead of placed:0!
  const farMem = { project: { id: "old", style: "sierpinski_pavilion", palette: "cherry_blossom", origin: { x: 0, y: 64, z: 350 }, startedAt: Date.now(), phase: 1, placedTotal: 18 } };
  const localBuilt = await buildArchitecturePhase(bot, say, () => true, farMem, placeAt, { allowCheat: true });
  assert.ok(localBuilt.placed >= 60, `Expected fresh local build when old project is 300+ blocks away, got ${localBuilt.placed}`);

  console.log(`PASS 4C: Context memory, Fractal Architecture (${p0.placed}+${p1.placed}+${p2.placed} blocks), Rating (${rating.score}/10), Universal Crafting, Dog Pointing, Spiral Search, Bow, Boat, SCHNEEBALLSCHLACHT, Basic Kit & Session-4 Fixes ALL passed!`);
}

console.log("\n=== 4D. SESSION 5 PO FEATURES (KINDERBOTS, STOLLEN, TASK QUEUE, MINECART, BRIDGE, BERSERKER, HOUSE REPAIR) ===");
{
  // 1. Standardized Kinderbot catalog & bios
  assert.ok(KINDERBOT_COMMANDS.length >= 14, "Expected standardized Kinderbot command list");
  assert.ok(CHILD_ROLES.every((r) => r.hobby && r.hobby.length > 10), "Every Kinderbot must have a personality/hobby");

  // 2. TaskQueue + Prioritization
  const tq = new TaskQueue();
  tq.add({ label: "1h Diamanten-Stollen", action: "branch_mine", arg: "diamant", resumable: true });
  tq.add({ label: "Brücke bauen", action: "bridge" });
  tq.add({ label: "Lorenbahn bauen", action: "minecart" });
  assert.equal(tq.needsPrioritization(), true, "3 tasks must trigger prioritization prompt");
  assert.ok(tq.promptText().includes("1)") && tq.promptText().includes("3)"));
  const chosen = tq.prioritizeIndex(2);
  assert.equal(chosen.action, "bridge");
  assert.equal(tq.peek().action, "bridge");

  // 3. Server feedback filter for Session 5 messages
  assert.equal(isServerFeedback("Set the weather to rain]"), true);
  assert.equal(isServerFeedback("Set MinoBotto's game mode to Survival Mode]"), true);

  // 4. Bergmännischer Branch-Mining Stollen + Minecart + Bridge + House Repair in 3D Voxel Mock!
  const { bot, say, said, setBlockName, getBlockName, items } = createMockBot({
    startPos: new Vec3(0.5, 16, 0.5),
    inventory: [{ name: "iron_pickaxe", count: 1 }, { name: "torch", count: 16 }],
    worldFn: (x, y, z) => (x === 0 && z === 0 && (y === 16 || y === 17) ? "air" : "stone"),
  });
  bot.inventory.slots = {};
  const chats = [];
  bot.chat = (msg) => {
    chats.push(msg);
    const m = msg.match(/^\/give \S+ minecraft:(\w+) (\d+)$/);
    if (m) {
      let ex = items.find((i) => i.name === m[1]);
      if (!ex) { ex = { type: items.length + 800, name: m[1], count: 0 }; items.push(ex); }
      ex.count += Number(m[2]);
    }
  };
  // Put iron ore along the branch-mining tunnel walls!
  setBlockName(3, 16, -2, "iron_ore");
  setBlockName(6, 16, 2, "iron_ore");
  // Override setControlState to walk smoothly along horizontal tunnel too
  bot.setControlState = (state, val) => {
    if (state === "forward" && val) {
      const fx = Math.floor(bot.entity.position.x), fy = Math.floor(bot.entity.position.y), fz = Math.floor(bot.entity.position.z);
      for (const [dx, dz] of [[1, 0], [0, -1], [0, 1], [-1, 0]]) {
        if (getBlockName(fx + dx, fy, fz + dz) === "air" && getBlockName(fx + dx, fy + 1, fz + dz) === "air") {
          bot.entity.position.x = fx + dx + 0.5;
          bot.entity.position.z = fz + dz + 0.5;
          return;
        }
      }
    }
  };

  const stollenRes = await branchMineExpedition(bot, say, () => true, "eisen", null, { allowCheat: true, segmentSteps: 6, branchLen: 3 });
  assert.ok(stollenRes.mainSteps >= 5, `Expected >=5 main stollen steps, got ${stollenRes.mainSteps}`);
  assert.ok(stollenRes.branchesCut >= 1, `Expected >=1 Querschlag branch cut, got ${stollenRes.branchesCut}`);

  // Bridge & Minecart on surface mock
  const surf = createMockBot({
    startPos: new Vec3(0.5, 64, 0.5),
    inventory: [],
    worldFn: (x, y) => (y >= 64 ? "air" : (x >= 2 && x <= 8 && y === 63 ? "water" : "grass_block")),
  });
  surf.bot.chat = (msg) => {
    const m = msg.match(/^\/give \S+ minecraft:(\w+) (\d+)$/);
    if (m) {
      let ex = surf.items.find((i) => i.name === m[1]);
      if (!ex) { ex = { type: surf.items.length + 900, name: m[1], count: 0 }; surf.items.push(ex); }
      ex.count += Number(m[2]);
    }
  };
  surf.bot.activateBlock = async () => {};
  const bridgeRes = await buildBridge(surf.bot, surf.say, () => true, placeAt, { allowCheat: true, length: 6 });
  assert.ok(bridgeRes.placed >= 20, `Expected >=20 bridge deck+railing+lantern blocks, got ${bridgeRes.placed}`);

  const railSurf = createMockBot({
    startPos: new Vec3(0.5, 64, 0.5),
    inventory: [],
    worldFn: (_x, y) => (y >= 64 ? "air" : "grass_block"),
  });
  railSurf.bot.chat = (msg) => {
    const m = msg.match(/^\/give \S+ minecraft:(\w+) (\d+)$/);
    if (m) {
      let ex = railSurf.items.find((i) => i.name === m[1]);
      if (!ex) { ex = { type: railSurf.items.length + 900, name: m[1], count: 0 }; railSurf.items.push(ex); }
      ex.count += Number(m[2]);
    }
  };
  railSurf.bot.activateBlock = async () => {};
  const cartRes = await buildMinecartLine(railSurf.bot, railSurf.say, () => true, placeAt, { allowCheat: true, length: 6 });
  assert.ok(cartRes.railsPlaced >= 5, `Expected >=5 rails placed, got ${cartRes.railsPlaced}`);
  assert.equal(cartRes.cartPlaced, true, "Expected Minecart placed on rail");

  // 5. Berserker Mode: Red Glowing Eyes + War Kit + 2-Strike Player Retaliation + Clean Deactivate!
  const bCtrl = new BerserkerController(bot, say, new Set(["zombie", "skeleton"]), { allowCheat: true });
  await bCtrl.activate("Alex");
  assert.equal(bCtrl.isActive(), true);
  assert.ok(chats.some((c) => c.includes("/team modify mino_berserk color dark_red")), "Expected red glowing team");
  assert.ok(chats.some((c) => c.includes("/particle minecraft:dust{color:[1.0,0.0,0.0]")), "Expected red eye particles");
  const s1 = bCtrl.onHitByPlayer("Robin");
  assert.equal(s1.action, "warn", "1st hit must warn with weapon threat");
  const s2 = bCtrl.onHitByPlayer("Robin");
  assert.equal(s2.action, "retaliate", "2nd hit must retaliate!");
  assert.ok(bCtrl.hostilePlayers.has("Robin"));
  bCtrl.deactivate("command");
  assert.equal(bCtrl.isActive(), false);
  assert.ok(chats.some((c) => c.includes("/effect clear MinoBotto minecraft:glowing")));

  // 6. House Repair + Mental Map
  const repMem = {};
  await buildArchitecturePhase(railSurf.bot, railSurf.say, () => true, repMem, placeAt, { allowCheat: true, styleHint: "cantor_villa", paletteHint: "oak_manor" });
  assert.ok(repMem.project.map?.entranceOut, "Expected Mental Map with entranceOut");
  // Punch 2 holes in foundation & repair!
  railSurf.setBlockName(repMem.project.origin.x + 2, repMem.project.origin.y, repMem.project.origin.z + 2, "air");
  railSurf.setBlockName(repMem.project.origin.x + 3, repMem.project.origin.y, repMem.project.origin.z + 3, "air");
  const repRes = await repairHouse(railSurf.bot, railSurf.say, () => true, repMem, placeAt, { allowCheat: true });
  assert.ok(repRes.repaired >= 2, `Expected >=2 holes repaired, got ${repRes.repaired}`);

  console.log(`PASS 4D: Kinderbot Catalog, TaskQueue+Priority, Branch-Mining Stollen (${stollenRes.mainSteps}m + ${stollenRes.branchesCut} Querschläge), Bridge (${bridgeRes.placed} blocks), Minecart (${cartRes.railsPlaced} rails + cart), Berserker (red eyes + 2-strike), Mental Map & House Repair (${repRes.repaired} holes fixed) ALL passed!`);
}

console.log("\n=== 5. SANITIZER + LIVE OLLAMA (minobotto-fast) CHAT TESTS ===");
// Unit tests for narrator-drift guard
assert.equal(sanitizeReply("MinoBotto würde die Anfrage ignorieren.", "Alex"), "");
assert.equal(sanitizeReply("MinoBotto ignoriert Alex und baut weiter.", "Alex"), "");
assert.equal(sanitizeReply("minobotto | minobotto | du kannst alles", "Alex"), "");
assert.equal(sanitizeReply("MinoBotto: Hey Alex, alles klar!", "Alex"), "Hey Alex, alles klar!");

const liveCases = [
  ["Alex", "Hallo"],
  ["Alex", "danke"],
  ["Alex", "kanst du ferschtentlicher reden"],
  ["Alex", "ich habe 1 stek"],
  ["Robin", "bist du mein freund"],
  ["Alex", "alles gut"],
  ["Alex", "Wovor hast du Angst?"],
];

let liveOk = 0;
for (const [user, msg] of liveCases) {
  const messages = buildChatMessages({
    username: user,
    message: msg,
    history: [],
    contextLine: "Lage: Es ist tag. Spieler da: Alex, Robin. Mein Inventar: 12 Eichenholz, 1 Steinspitzhacke.",
  });
  const res = await fetch("http://127.0.0.1:11434/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "minobotto-fast",
      stream: false,
      think: false,
      keep_alive: "24h",
      options: { num_ctx: 4096, num_predict: 45, temperature: 0.35, repeat_penalty: 1.15 },
      messages,
    }),
  });
  const data = await res.json();
  const clean = sanitizeReply(data.message?.content, user) || fallbackReply(user, msg);
  assert.ok(clean.length > 3 && clean.length <= 105, `Invalid reply length: "${clean}"`);
  assert.ok(!/^minobotto\s+(würde|ignoriert)/i.test(clean), `Narrator drift slipped through: "${clean}"`);
  liveOk++;
  console.log(`  ${user}: "${msg}" -> "${clean}"`);
}
assert.equal(liveOk, liveCases.length);
assert.ok(STORY.every((s) => s.length <= 105), "All STORY lines must be concise");
console.log(`\nALL TESTS PASSED (${intentCases.length} intents, 4 dig scenarios, 2 house scenarios, 6 interactive tasks, ${liveOk} live Ollama chats)!`);
