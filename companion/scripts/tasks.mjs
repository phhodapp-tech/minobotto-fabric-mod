/**
 * MinoBotto tasks — reliable gathering, house building (with doors!),
 * door usage, TNT placement & safe detonation, armor/crafting intents,
 * smelting, giving, picking up drops, snowball fights, fighting, sleeping,
 * and Bot Father command parsing.
 */
import { Vec3 } from "vec3";
import pathfinderPkg from "mineflayer-pathfinder";
import { germanName, inventoryCounts, inventorySummary, normalizeKidText, matchKnowledge } from "./chat.mjs";
import { kitUp, craftSmart, cheatGive, equipArmor } from "./life.mjs";

import { SafeMovements as Movements } from "./navigation.mjs";
const { goals } = pathfinderPkg;

export const QUIET_MS = 4 * 60 * 1000;

export const LOGS = [
  "oak_log", "spruce_log", "birch_log", "jungle_log", "acacia_log",
  "dark_oak_log", "mangrove_log", "cherry_log", "pale_oak_log", "crimson_stem", "warped_stem",
  "stripped_oak_log", "stripped_spruce_log", "stripped_birch_log", "stripped_jungle_log",
  "stripped_acacia_log", "stripped_dark_oak_log", "stripped_cherry_log",
  "stripped_oak_wood", "stripped_spruce_wood", "stripped_birch_wood", "stripped_dark_oak_wood",
];
export const PLANKS = [
  "oak_planks", "spruce_planks", "birch_planks", "jungle_planks", "acacia_planks",
  "dark_oak_planks", "mangrove_planks", "cherry_planks", "pale_oak_planks", "crimson_planks", "warped_planks",
];
export const DOORS = [
  "oak_door", "spruce_door", "birch_door", "jungle_door", "acacia_door",
  "dark_oak_door", "mangrove_door", "cherry_door", "pale_oak_door",
];
export const COBBLE = ["cobblestone", "cobbled_deepslate", "stone", "deepslate", "andesite", "diorite", "granite", "stone_bricks"];
export const BUILD_BLOCKS = [...PLANKS, "cobblestone", "cobbled_deepslate", "stone_bricks", ...LOGS];
export const ORES = [
  "coal_ore", "deepslate_coal_ore",
  "iron_ore", "deepslate_iron_ore",
  "copper_ore", "deepslate_copper_ore",
  "gold_ore", "deepslate_gold_ore",
  "diamond_ore", "deepslate_diamond_ore",
  "redstone_ore", "deepslate_redstone_ore",
  "lapis_ore", "deepslate_lapis_ore",
  "emerald_ore", "deepslate_emerald_ore",
];
export const ORE_DROPS = [
  "coal", "raw_iron", "raw_copper", "raw_gold", "diamond", "redstone", "lapis_lazuli", "emerald",
  "iron_ingot", "copper_ingot", "gold_ingot",
];
const CROPS = ["wheat", "carrots", "potatoes", "beetroots"];
export const AXES = ["netherite_axe", "diamond_axe", "iron_axe", "copper_axe", "stone_axe", "golden_axe", "wooden_axe"];
export const PICKS = ["netherite_pickaxe", "diamond_pickaxe", "iron_pickaxe", "copper_pickaxe", "stone_pickaxe", "golden_pickaxe", "wooden_pickaxe"];
export const SHOVELS = ["netherite_shovel", "diamond_shovel", "iron_shovel", "copper_shovel", "stone_shovel", "golden_shovel", "wooden_shovel"];
export const HOES = ["netherite_hoe", "diamond_hoe", "iron_hoe", "copper_hoe", "stone_hoe", "golden_hoe", "wooden_hoe"];
export const SWORDS = ["netherite_sword", "diamond_sword", "iron_sword", "copper_sword", "stone_sword", "golden_sword", "wooden_sword"];
export const FOOD = [
  "cooked_beef", "cooked_porkchop", "cooked_chicken", "cooked_mutton", "bread",
  "baked_potato", "golden_carrot", "apple", "carrot", "cooked_cod", "cooked_salmon", "sweet_berries",
];

const REPLACEABLE = new Set([
  "air", "cave_air", "void_air", "short_grass", "tall_grass", "grass", "fern", "large_fern",
  "dandelion", "poppy", "blue_orchid", "allium", "azure_bluet", "red_tulip", "orange_tulip",
  "white_tulip", "pink_tulip", "oxeye_daisy", "cornflower", "lily_of_the_valley", "pink_petals",
  "wildflowers", "leaf_litter", "bush", "dead_bush", "snow", "vine", "seagrass",
  "water", "flowing_water",
]);

const PLAYER_STRUCTURE_MARKERS = [
  "_planks", "_door", "_bed", "_stairs", "_slab", "_fence", "_wool", "_concrete",
  "chest", "barrel", "furnace", "blast_furnace", "smoker", "crafting_table", "glass", "glass_pane",
  "torch", "wall_torch", "cobblestone", "stone_bricks",
];

const SMELTABLE = [
  "raw_iron", "raw_gold", "raw_copper", "iron_ore", "gold_ore", "copper_ore",
  "beef", "porkchop", "chicken", "mutton", "cod", "salmon", "potato", "sand",
];
const FUEL = ["coal", "charcoal", ...PLANKS, ...LOGS, "stick"];

function isPlayerStructureBlock(name) {
  if (!name) return false;
  return PLAYER_STRUCTURE_MARKERS.some((m) => (m.startsWith("_") ? name.endsWith(m) : name === m));
}

function isReplaceable(block) {
  if (!block) return false;
  return REPLACEABLE.has(block.name);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function detectCraftTarget(t) {
  if (/\bschwert\b/.test(t)) return "schwert";
  if (/\bspitzhacke\b/.test(t)) return "spitzhacke";
  if (/\baxt\b/.test(t)) return "axt";
  if (/\bschaufel\b/.test(t)) return "schaufel";
  if (/\bhacke\b/.test(t)) return "hacke";
  if (/\bhelm\b/.test(t)) return "helm";
  if (/\bbrustpanzer\b/.test(t)) return "brustpanzer";
  if (/\bhose\b/.test(t)) return "hose";
  if (/\bstiefel\b/.test(t)) return "stiefel";
  if (/\brüstung\b/.test(t)) return "ruestung";
  if (/\bschild\b/.test(t)) return "schild";
  if (/\bbogen\b/.test(t)) return "bogen";
  if (/\bpfeil|pfeile\b/.test(t)) return "pfeile";
  if (/\bfackeln\b/.test(t)) return "fackeln";
  if (/\bofen\b/.test(t)) return "ofen";
  if (/\bkiste\b/.test(t)) return "kiste";
  if (/\btür\b/.test(t)) return "tuer";
  if (/\bbett\b/.test(t)) return "bett";
  if (/\bbrot\b/.test(t)) return "brot";
  if (/\bwerkbank\b/.test(t)) return "werkbank";
  if (/\bbretter|planken\b/.test(t)) return "bretter";
  if (/\bstock|stöcke\b/.test(t)) return "stock";
  if (/\bfeuerzeug\b/.test(t)) return "feuerzeug";
  if (/\btnt\b/.test(t)) return "tnt";
  return null;
}

/**
 * Kid-friendly, context-aware intent parser.
 * Uses recentIntents (last 5 turns within 60s) to understand follow-ups like:
 *   "ge ins bott" -> "boot meinte ich" => mount_boat
 *   "gib all dein holz" -> "und holz stamm bitte auch ale" => give:wood:all
 * Returns null OR { action, arg?, also?, all?, count? }.
 */
export function intentOf(text, recentIntents = []) {
  const raw = String(text || "");
  const t = normalizeKidText(raw);
  if (!t) return null;

  if (/\bdu bist (?:jetzt )?frei\b/.test(t) && !/\b(?:nicht|nie) frei\b/.test(t)) return { action: "own_work" };
  if (/\bberuhige? dich\b/.test(t)) return { action: "berserk_off" };

  // Check before TNT, commands and context retries. Never treat a prohibition as permission.
  const negative = /\b(?:nicht|nie|kein(?:e|en|em|er|es)?)\b/g;
  if (t.search(negative) !== -1) {
    if (/\bfolg(?:e|en)?\b/.test(t)) return { action: "stay" };
    if (/\bberserker\b/.test(t)) return { action: "berserk_off" };
    if (/\bnicht mehr\b/.test(t)) return { action: "stop" };
    if (intentOf(t.replace(negative, " "), [])) return { action: "ack_negation" };
    return null;
  }

  const now = Date.now();
  const prevTurn = Array.isArray(recentIntents)
    ? [...recentIntents].reverse().find((x) => x && (now - (x.t || 0)) < 65_000)
    : null;

  // 0. Context follow-up resolution!
  if (prevTurn) {
    // Correction: "boot meinte ich" after "ge ins bott"
    if (/\bmeinte ich\b/.test(t) || /\bich meine\b/.test(t)) {
      if (/\bboot\b/.test(t)) return { action: "mount_boat" };
      const retryCombined = `${prevTurn.raw || ""} ${raw}`;
      const retried = intentOf(retryCombined, []);
      if (retried) return retried;
    }
    // Continuation of give: "und holz stamm bitte auch alle" right after a give command!
    if (prevTurn.action === "give" && /^(und|auch|noch)\b/.test(t) && /\b(auch|alle|alles|bitte|stamm|holz|stein|erz|eisen|kupfer|kohle)\b/.test(t)) {
      const q = detectItemQuery(t);
      return { action: "give", arg: q, all: /\b(alles|alle|ganz|komplett|auch)\b/.test(t) };
    }
  }

  // 0B. Standardized !kb Kinderbot Command Prefix!
  if (/^!kb\b/.test(t)) {
    const rest = t.replace(/^!kb\s*/, "").trim();
    if (!rest || /^hilfe\b/.test(rest)) return { action: "bot_help" };
    if (/^(liste|wer|vorstellen|team)\b/.test(rest)) return { action: "bot_intro" };
    if (/^status\b/.test(rest)) return { action: "bot_status" };
    if (/^(weg|raus|stopp_alle)\b/.test(rest)) return { action: "dismiss_bots" };
    if (/^(rufen|ruf|hol|spawn)\b/.test(rest)) {
      const m = rest.match(/\b(\d+)\b/);
      const count = m ? Math.min(10, Math.max(1, Number(m[1]))) : 2;
      const role = /\bholz\b/.test(rest) ? "wood" : /\bgrab|mine\b/.test(rest) ? "mine" : /\bbau\b/.test(rest) ? "house" : /\bwach|kampf\b/.test(rest) ? "fight" : /\bbumm|tnt\b/.test(rest) ? "tnt" : null;
      return { action: "spawn_bots", arg: { count, role } };
    }
    if (/^holz\b/.test(rest)) return { action: "order_bots", arg: { order: "wood" } };
    if (/^stollen\b/.test(rest)) {
      const ore = /\bdiamant\b/.test(rest) ? "diamant" : /\bgold\b/.test(rest) ? "gold" : /\bkohle\b/.test(rest) ? "kohle" : "eisen";
      return { action: "order_bots", arg: { order: "stollen", arg: ore } };
    }
    if (/^mine\b/.test(rest)) return { action: "order_bots", arg: { order: "mine" } };
    if (/^bauen\b/.test(rest)) return { action: "order_bots", arg: { order: "house" } };
    if (/^brücke\b/.test(rest)) return { action: "order_bots", arg: { order: "bridge" } };
    if (/^(lore|minecart)\b/.test(rest)) return { action: "order_bots", arg: { order: "minecart" } };
    if (/^(kampf|wache)\b/.test(rest)) return { action: "order_bots", arg: { order: "fight" } };
    if (/^folge\b/.test(rest)) return { action: "order_bots", arg: { order: "follow" } };
    if (/^(bleib|stopp|stop)\b/.test(rest)) return { action: "order_bots", arg: { order: "stop" } };
    if (/^tnt\b/.test(rest)) return { action: "order_bots", arg: { order: "tnt" } };
    return { action: "bot_help" };
  }

  // 0C. Task Queue Prioritization answers ("1", "2", "3", "liste löschen", "aufgaben")
  if (/^[1-4]$/.test(t)) return { action: "task_priority", arg: Number(t) };
  if (/\b(liste löschen|aufgaben löschen|alle aufgaben weg|vergiss die aufgaben)\b/.test(t)) {
    return { action: "task_clear" };
  }
  if (/\b(aufgabenliste|was steht an|welche aufgaben)\b/.test(t)) {
    return { action: "task_list" };
  }

  // 0D. Berserker Mode ON / OFF!
  if (/\bberserker\b/.test(t) || /\b(beruhig dich|friedlich werden|wieder lieb)\b/.test(t)) {
    if (/\b(aus|stopp|stop|ende|beenden|beruhig|friedlich|lieb|nicht)\b/.test(t)) {
      return { action: "berserk_off" };
    }
    return { action: "berserk_on" };
  }

  // 1. Stay put vs hard stop (ALWAYS catch "folge mir nicht" / "nicht mehr folgen" BEFORE follow!)
  if (
    /\b(folge mir nicht|nicht.*folge|nicht mehr.*folge|bleib hier|bleib da|bleib bleib|bleib stehen|bleib bitte|warte|steh still|bleib dort)\b/.test(t) ||
    (/^bleib\b/.test(t) && !/\b(bau|grab)\b/.test(t))
  ) {
    return { action: "stay" };
  }
  if (/\b(stopp|stop|lass das|hör auf|hoer auf|nicht mehr|halt an)\b/.test(t)) {
    return { action: "stop" };
  }

  // Dismiss the main bot from following, not the helpers. A stay request still means stay.
  if (!/\b(nicht|kein\w*|kinderbots|helfer|bots)\b/.test(t) &&
      /\b(?:geh(?:e)?(?:\s+(?:jetzt|mal|bitte|endlich))*\s+weg|lass (?:mich|uns) (?:in ruhe|allein[e]?)|mach dein (?:eigenes )?ding|arbeite allein[e]? weiter|verschwinde?|hau ab)\b/.test(t)) return { action: "own_work" };

  // 1B. Sprint / faster follow ("schneller", "rennen", "beeil dich")
  if (/^(schneller|rennen|renn|lauf schneller|beeil dich|sprint)\b/.test(t)) {
    return { action: "sprint_follow" };
  }

  // 1C. House repair ("kannst du dein haus reparieren", "da sind löcher in deinem haus")
  if (/\breparieren\b/.test(t) && /\b(haus|hütte|bau|wand|dach|löcher|reparieren)\b/.test(t)) {
    return { action: "repair_house" };
  }

  // 1D. Need more help -> Bot Father automatically summons Kinderbots!
  if (/\b(brauchen mehr hilfe|mehr hilfe|brauche mehr hilfe|hol verstärkung|verstärkung|kinderbot.*befehle|bot.*befehle)\b/.test(t)) {
    if (/\bbefehle\b/.test(t)) return { action: "bot_help" };
    return { action: "spawn_bots", arg: { count: 2, role: null } };
  }

  // 1E. Ask about Kinderbots -> Bot Father tells stories about who they are & what they love doing!
  if (/\b(kinderbots|helfer|bots)\b/.test(t) && /\b(erzähl|wer sind|was machen|vorstellen|namen|über deine|kennen)\b/.test(t)) {
    return { action: "bot_intro" };
  }

  // 1F. Bridge & Minecart building!
  if (/\bbrücke\b/.test(t) && /\b(bau|baue|bauen|mach|mache|hier|über)\b/.test(t)) {
    return { action: "bridge" };
  }
  if (/\bminecart\b/.test(t) && /\b(bau|baue|bauen|leg|lege|mach|mache|strecke|bahn)\b/.test(t)) {
    return { action: "minecart" };
  }

  // 2. Boat mount / dismount ("ge ins boot", "ins boot", "steig aus")
  if (/\b(ins boot|steig.*boot|geh.*boot|setz.*boot|boot fahren)\b/.test(t)) {
    return { action: "mount_boat" };
  }
  if (/\b(aussteigen|steig aus|raus aus.*boot|verlass.*boot)\b/.test(t)) {
    return { action: "dismount" };
  }

  // 3. Architecture rating of kids' builds! ("bewerte mein haus", "wie findest du mein haus")
  if (
    /\bbewerten\b/.test(t) ||
    (/\b(wie findest du|wie ist|wie gefällt dir)\b/.test(t) && /\b(haus|bauwerk|turm|burg|hütte|gebaute|projekt)\b/.test(t))
  ) {
    return { action: "rate_build" };
  }

  // 4. Bot Father commands (handles "kinderbots", "kinder bot s", "kinder bots", "helfer", "bots")
  if (/\b(kinderbots|helfer|bots)\b/.test(t)) {
    if (/\b(weg|wegschicken|raus|entlass|verschwind|schick.*weg|alle weg)\b/.test(t)) {
      return { action: "dismiss_bots" };
    }
    if (/\b(wie viele|status|wer ist da|welche)\b/.test(t)) {
      return { action: "bot_status" };
    }
    if (/\b(ruf|rufe|hol|hole|spawn|starte|komm|kommt|mehr|brauche|mach|bitte)\b/.test(t)) {
      const m = t.match(/\b(\d+)\b/);
      const count = m ? Math.min(10, Math.max(1, Number(m[1]))) : /\b(team|alle|mehrere|machtfole|mächtige)\b/.test(t) ? 3 : 1;
      let role = null;
      if (/\b(holz|holzfäller)\b/.test(t)) role = "wood";
      else if (/\b(grab|mine|berg)\b/.test(t)) role = "mine";
      else if (/\b(bau|haus)\b/.test(t)) role = "house";
      else if (/\b(wache|kampf|kämpfen|bodyguard)\b/.test(t)) role = "fight";
      else if (/\b(tnt|bumm|spreng)\b/.test(t)) role = "tnt";
      return { action: "spawn_bots", arg: { count, role } };
    }
    if (/\b(holz|baum|hacken)\b/.test(t)) return { action: "order_bots", arg: { order: "wood" } };
    if (/\b(grab|graben|bedrock)\b/.test(t)) return { action: "order_bots", arg: { order: "dig", arg: /\bbedrock\b/.test(t) ? "deep" : "normal" } };
    if (/\b(stein|erz|kohle|eisen|diamant)\b/.test(t)) return { action: "order_bots", arg: { order: "mine" } };
    if (/\b(haus|bauen)\b/.test(t)) return { action: "order_bots", arg: { order: "house" } };
    if (/\b(kämpfen|monster)\b/.test(t)) return { action: "order_bots", arg: { order: "fight" } };
    if (/\b(rüstung|helm)\b/.test(t)) return { action: "order_bots", arg: { order: "equip_armor" } };
    if (/\b(tnt|spreng)\b/.test(t)) return { action: "order_bots", arg: { order: "tnt" } };
    if (/\b(folge|komm|mir)\b/.test(t)) return { action: "order_bots", arg: { order: "follow" } };
    if (/\b(stopp|stop|bleib)\b/.test(t)) return { action: "order_bots", arg: { order: "stop" } };
  }
  if (/\b(minoholz|minograber|minobauer|minowache|minobumm)\b/.test(t)) {
    const roleMap = { minoholz: "wood", minograber: "mine", minobauer: "house", minowache: "fight", minobumm: "tnt" };
    const hit = Object.keys(roleMap).find((k) => t.includes(k));
    return { action: "spawn_bots", arg: { count: 1, role: roleMap[hit] } };
  }

  // 5. TNT!
  if (/\b(tnt|spreng|sprengen|sprengstoff|bombe|explosion|zünd.*tnt|zuend.*tnt)\b/.test(t)) {
    if (/\b(craft|mach|bau)\b/.test(t) && !/\b(zünd|zuend|spreng|setz|benutzen|explosion)\b/.test(t)) {
      return { action: "craft_item", arg: "tnt" };
    }
    return { action: "tnt" };
  }

  // 6. Refuse destroying kids' buildings
  if (
    /\b(kaputt|zerstören|reiß.*ab|reiss.*ab|abreiß|abreiss)\b/.test(t) ||
    (/\bhaus\b/.test(t) && /\b(weg|wegmachen|abbauen|kaputt|zerstören)\b/.test(t))
  ) {
    return { action: "refuse_destroy" };
  }

  // 8. Playful threats & help
  if (/\btotmachen\b/.test(t) || /\b(hau dich|schlag dich|kill dich)\b/.test(t)) {
    return { action: "playful_threat" };
  }
  if (/\b(was kannst du|was alles kannst|hilfe|kommandos|befehle)\b/.test(t)) {
    return { action: "help" };
  }

  // 9. Bow shooting & snowball throwing!
  if (/\bschießen\b/.test(t) || (/\bbogen\b/.test(t) && /\b(benutzen|schießen|monster|ziel|feuern)\b/.test(t))) {
    return { action: "shoot_bow" };
  }
  if (/\bschneeball\b/.test(t) || /\bschneeballschlacht\b/.test(t)) {
    return { action: "snowball" };
  }

  // 10. Doors!
  if (/\btür\b/.test(t) && !/\b(craft|mach.*eine|bau.*eine)\b/.test(t)) {
    if (/\b(zu|zumach|schließ|schliess)\b/.test(t)) return { action: "door", arg: "close" };
    if (/\b(auf|öffn|oeffn|benutzen|durch)\b/.test(t)) return { action: "door", arg: "open" };
    return { action: "door", arg: "toggle" };
  }

  // 11. Armor equipping
  if (
    (/\b(zieh|anziehen|anlegen|aufsetzen|trag|trage|nimm)\b/.test(t) && /\b(rüstung|helm|brustpanzer|hose|stiefel|schild)\b/.test(t)) ||
    /\b(rüstung|helm|brustpanzer|hose|stiefel)\b.*\b(an|anziehen)\b/.test(t)
  ) {
    let slot = null;
    if (/\bhelm\b/.test(t)) slot = "head";
    else if (/\bbrustpanzer\b/.test(t)) slot = "torso";
    else if (/\bhose\b/.test(t)) slot = "legs";
    else if (/\bstiefel\b/.test(t)) slot = "feet";
    else if (/\bschild\b/.test(t)) slot = "off-hand";
    return { action: "equip_armor", arg: slot };
  }

  // 11B. Break/grab specific utility block ("bau die werkbank ab", "schnapp dir die werkbank") — NEVER build a house!
  if (
    /\b(?:bau|baue|hack|mach)\s+(?:mal\s+)?(?:die|den|das|eine[n]?)\s+(?:werkbank|ofen|kiste|bett)\s+ab\b/.test(t) ||
    (/\b(schnapp|nimm|hol)\b/.test(t) && /\b(werkbank|ofen)\b/.test(t) && !/\b(craft|mach|bauen|baum|holz)\b/.test(t))
  ) {
    const target = /\bwerkbank\b/.test(t) ? "crafting_table" : /\bofen\b/.test(t) ? "furnace" : /\bkiste\b/.test(t) ? "chest" : "crafting_table";
    return { action: "break_block", arg: target };
  }

  // 11C. Generic crafting on the crafting table ("BAUE ETWAS AUF DER WERKBANK", "benutz die werkbank", "crafte etwas")
  if (
    (/\bauf der werkbank\b/.test(t) || /\ban der werkbank\b/.test(t) || /\bwerkbank benutzen\b/.test(t)) ||
    (/\b(craft|crafte|craften)\b/.test(t) && /\b(etwas|was|mal)\b/.test(t))
  ) {
    return { action: "craft_at_table" };
  }

  // 11D. Inventory check BEFORE "hast du <item>" when player asks "was hast du alles im inventar"!
  if (/\b(was hast du.*inventar|was hast du dabei|was trägst du|zeig.*inventar|rucksack)\b/.test(t)) {
    return { action: "inventory" };
  }

  // 11E. "hast du (auch) ein <item>?" -> truthful inventory check + craft offer!
  if (/\bhast du\b/.test(t) && !/\b(dabei|inventar|rucksack)\b/.test(t)) {
    const m = t.match(/hast du\s+(?:auch\s+)?(?:noch\s+)?(?:ein(?:e[nm]?)?\s+)?([a-zäöüß_]{3,24})/);
    if (m && !["lust", "zeit", "angst", "hunger", "recht", "gesehen", "alles", "etwas", "was", "eine", "einen"].includes(m[1])) {
      return { action: "has_item", arg: m[1] };
    }
  }

  // 12. Universal crafting ("crafte eine laterne", "werkbank bauen", "baue mir eine spitzhacke", "stöcke")
  const knownCraft = detectCraftTarget(t);
  const craftVerb = /\b(mach|mache|machen|craft|crafte|craften|herstell\w*|erstell\w*|bau|baue|bauen)\b/.test(t);
  const giveAfter = /\b(mir|für mich|fuer mich)\b/.test(t);
  if (knownCraft && craftVerb && !/\babbauen\b/.test(t) && !/\bab\b/.test(t) && !/\bhaus|hütte|palast|villa|turm|fraktal\b/.test(t)) {
    return { action: "craft_item", arg: knownCraft, giveAfter };
  }
  if (/^(stock|fackeln|werkbank|bretter|ofen|kiste)$/.test(t)) {
    return { action: "craft_item", arg: t };
  }
  if (
    /\b(mach|mache|machen|craft|crafte|craften|herstell\w*|erstell\w*|bau dir|baue dir|bau mir|baue mir|bau ein|baue ein|bau eine|baue eine|bau einen|baue einen)\b/.test(t) &&
    !/\babbauen\b/.test(t) && !/\bab\b/.test(t) &&
    !/\bhaus|hütte|palast|villa|turm|fraktal\b/.test(t)
  ) {
    const m = t.match(/(?:crafte?|mache?n?|herstell\w*|erstell\w*|baue?)\s+(?:mir\s+|dir\s+)?(?:damit\s+)?(?:ein(?:e[nm]?)?\s+)?([a-zäöüß_]{3,24})/);
    if (m && !["mal", "bitte", "das", "hier", "schnell", "weiter", "neu", "neues", "etwas", "was", "eine", "einen"].includes(m[1])) {
      return { action: "craft_item", arg: m[1], giveAfter };
    }
  }

  // 13. Eating
  if (/\b(iss|esse|friss)\b/.test(t) || (/\bessen\b/.test(t) && /\b(du|musst|etwas|was|brot|steak|apfel)\b/.test(t) && !/\b(gib|hol|jage)\b/.test(t))) {
    const pref = /\bbrot\b/.test(t) ? "bread" : /\bsteak\b/.test(t) ? "cooked_beef" : /\bapfel\b/.test(t) ? "apple" : null;
    return { action: "eat", arg: pref };
  }

  // 14. Follow / come here
  if (/\b(komm|folge|herkommen|hierher|mitkommen|komm her|komm mit|zu mir|lauf.*zu mir)\b/.test(t)) {
    return { action: "follow" };
  }

  // 15. Persistent Bergmännischer Stollen Search vs Dog-Like Pointing!
  if (/\b(stollen|querschlag|bergbau)\b/.test(t)) {
    const m = t.match(/\b(eisen|diamant|kohle|kupfer|gold|erz)\b/);
    return { action: "branch_mine", arg: m ? m[1] : "eisen" };
  }
  if (/\b(such|suche|finde)\b/.test(t) && /\b(eisen|diamant|gold|erz)\b/.test(t) && !/\bzeigen\b/.test(t)) {
    const m = t.match(/\b(eisen|diamant|gold|erz)\b/);
    return { action: "branch_mine", arg: m ? m[1] : "eisen" };
  }
  if (
    (/\bzeigen\b/.test(t) && !/\b(inventar|rucksack|sachen)\b/.test(t)) ||
    (/\b(such|suche|finde)\b/.test(t) && /\b(kohle|kupfer|holz|sand|kies|ton|stein|schaf|tier|dorf|kiste|ofen|bett)\b/.test(t) && !/\babbauen\b/.test(t))
  ) {
    const m = t.match(/\b(eisen|kohle|kupfer|gold|diamant|holz|sand|kies|ton|stein|schaf|tier|dorf|kiste|ofen|bett)\b/);
    return { action: "search_point", arg: m ? m[1] : "eisen" };
  }

  // 16. Story / where / Minecraft knowledge
  if (/\b(wer bist|geschichte|erzähl|erzaehl)\b/.test(t)) return { action: "story" };
  if (/\b(wo ist|wo liegt|wo wohnst|wo bist du|wo hast du|wo war)\b/.test(t)) return { action: "where" };
  if (matchKnowledge(raw)) return { action: "know", arg: matchKnowledge(raw) };

  // Check compound suffixes ("und in die kiste legen" OR "und gib es mir")
  const alsoChest = /\b(kiste|truhe)\b/.test(t) && /\b(leg|lege|legen|rein|pack|packe|tu|tue|einlagern|in die kiste|in die truhe)\b/.test(t) ? "chest" : null;
  const alsoGive = /\b(gib|geben)\b/.test(t) && /\b(abbauen|hacken|hol|bau|baue)\b/.test(t) ? "give" : null;
  const compoundAlso = alsoChest || alsoGive;

  // 17. Standalone Give / drop items
  if (/\b(gib|geben|wirf mir|drop|hergeben|wieder geben|zurück)\b/.test(t) && !alsoGive && !/\bschneeball\b/.test(t)) {
    const query = detectItemQuery(t);
    const all = /\b(alles|alle|ganz|komplett|all)\b/.test(t);
    if (query === "food" && !all) return { action: "food" };
    return { action: "give", arg: query, all };
  }

  // 18. Pick up dropped items
  if (
    /\b(heb.*auf|aufheben|sammle.*ein|einsammeln|liegt hinter|liegt vor|liegt da|liegt neben|hier liegt)\b/.test(t) ||
    (/\bnimm\b/.test(t) && /\b(spitzhacke|axt|schwert|holz|stein|erz|essen|sachen|das|sie|ihn|brot)\b/.test(t))
  ) {
    return { action: "pickup" };
  }

  // 19. Smelt items
  if (/\b(schmelzen|schmelz|ofen)\b/.test(t)) return { action: "smelt" };

  // 20. Dig down / bedrock
  if (/\b(bedrock|schacht|tief graben|runter graben|grab.*runter|bau.*runter|treppe runter|bis zum bedrock)\b/.test(t)) {
    return { action: "dig", arg: /\b(bedrock|ganz runter|ganz tief|diamant)\b/.test(t) ? "deep" : "normal" };
  }
  if (/\b(grab|grabe|graben|runter|tief)\b/.test(t) && !/\b(holz|baum|stein|kohle|eisen)\b/.test(t)) {
    return { action: "dig", arg: "normal" };
  }

  // 21. Wood chopping (extract optional count!)
  if (/\b(holz|baum|stamm|hack|hacken|fäll|faell)\b/.test(t)) {
    const cm = t.match(/\b(\d{1,3})\b/);
    return { action: "wood", also: compoundAlso, count: cm ? Math.min(64, Math.max(1, Number(cm[1]))) : undefined };
  }

  // 22. Mining ores & stone (BEFORE inventory check so "baue bis du 100 bruchstein im inventar" mines 100 stone!)
  if (/\b(kohle|eisen|kupfer|gold|diamant|erz|stein|bruchstein|cobble|mine)\b/.test(t) || /\babbauen\b/.test(t)) {
    let target = "any";
    if (/\bkohle\b/.test(t)) target = "coal";
    else if (/\beisen\b/.test(t)) target = "iron";
    else if (/\bdiamant\b/.test(t)) target = "diamond";
    else if (/\bkupfer\b/.test(t)) target = "copper";
    else if (/\bgold\b/.test(t)) target = "gold";
    else if (/\bstein|bruchstein|cobble\b/.test(t)) target = "stone";
    const cm = t.match(/\b(\d{1,3})\b/);
    return { action: "mine", arg: target, also: compoundAlso, count: cm ? Math.min(128, Math.max(1, Number(cm[1]))) : undefined };
  }

  // 23. Inventory check (placed AFTER gather/mine so "bis du 100 bruchstein im inventar" never hijacks mine!)
  if (/\b(was hast du dabei|was trägst du|inventar|rucksack|zeig.*sachen)\b/.test(t)) {
    return { action: "inventory" };
  }

  // 24. House building & endless expansion ("bau ein haus", "erweitere dein haus", "bau ein neues fraktal haus")
  if (/\b(haus|hütte|huette|unterschlupf|palast|villa|fraktal|turm|erweiter\w*)\b/.test(t) || (/\b(bau|baue|bauen)\b/.test(t) && !/\babbauen\b/.test(t))) {
    const forceNew = /\b(neu|neues|neuen|anderes)\b/.test(t);
    let styleHint = null;
    if (/\bsierpinski\b/.test(t)) styleHint = "sierpinski_pavilion";
    else if (/\bmenger|turm\b/.test(t)) styleHint = "menger_tower";
    else if (/\bcantor|villa\b/.test(t)) styleHint = "cantor_villa";
    else if (/\bfibonacci\b/.test(t)) styleHint = "fibonacci_keep";
    else if (/\bmandala|kuppel\b/.test(t)) styleHint = "mandala_dome";
    return { action: "house", arg: { forceNew, styleHint } };
  }

  // 25. Sleep / chest / light / fight / food / farm / kit / craft / scout / gohome
  if (/\b(bett|schlaf|schlafen|hinlegen|alle schlafen)\b/.test(t)) return { action: "sleep" };
  if (/\b(kiste|truhe|einlagern)\b/.test(t)) return { action: "chest" };
  if (/\b(fackeln|licht|hell machen)\b/.test(t)) return { action: "light" };
  if (/\b(monster|mob|kämpfen|kampf|hilf mir|rette|zombie|skelett|spinne|creeper)\b/.test(t)) return { action: "fight" };
  if (/\b(futter|essen teilen|gib essen)\b/.test(t)) return { action: "food" };
  if (/\b(jage|jag|hol essen|hunger)\b/.test(t)) return { action: "hunt" };
  if (/\b(weizen|farm|pflanzen|ernte|acker|karotte|kartoffel)\b/.test(t)) return { action: "farm" };
  if (/\b(rüstzeug|werkzeug)\b/.test(t)) return { action: "kit" };
  if (/\b(craft|werkbank|bretter|planken|stock)\b/.test(t)) return { action: "craft" };
  if (/\b(bogen)\b/.test(t)) return { action: "craft_item", arg: "bogen" };
  if (/\b(pfeil|pfeile)\b/.test(t)) return { action: "craft_item", arg: "pfeile" };
  if (/\b(schild)\b/.test(t)) return { action: "craft_item", arg: "schild" };
  if (/\b(rüstung|helm|brustpanzer|hose|stiefel)\b/.test(t)) return { action: "equip_armor", arg: null };
  if (/\b(fenster|glas)\b/.test(t)) return { action: "window" };
  if (/\b(erkund|such dorf|schau dich um|tour|erkunde)\b/.test(t)) return { action: "scout" };
  if (/\b(nach hause|heim|zu hause)\b/.test(t)) return { action: "gohome" };

  return null;
}

function detectItemQuery(t) {
  if (/\b(spitzhacke)\b/.test(t)) return "pickaxe";
  if (/\b(axt)\b/.test(t)) return "axe";
  if (/\b(schwert)\b/.test(t)) return "sword";
  if (/\b(schaufel)\b/.test(t)) return "shovel";
  if (/\b(holz|baum|stamm|bretter|planken)\b/.test(t)) return "wood";
  if (/\b(kohle)\b/.test(t)) return "coal";
  if (/\b(eisen)\b/.test(t)) return "iron";
  if (/\b(kupfer)\b/.test(t)) return "copper";
  if (/\b(diamant)\b/.test(t)) return "diamond";
  if (/\b(erz|gold)\b/.test(t)) return "ore";
  if (/\b(stein|bruchstein|cobble)\b/.test(t)) return "stone";
  if (/\b(essen|futter|brot|fleisch|apfel|karotte|steak)\b/.test(t)) return "food";
  if (/\b(fackeln)\b/.test(t)) return "torch";
  if (/\b(tnt)\b/.test(t)) return "tnt";
  if (/\b(boot)\b/.test(t)) return "boat";
  if (/\b(wassereimer|eimer)\b/.test(t)) return "bucket";
  return "loot";
}

function have(bot, names) {
  const set = new Set(names);
  return bot.inventory.items().find((it) => set.has(it.name)) || null;
}

function countOf(bot, names) {
  const set = new Set(names);
  return bot.inventory.items().filter((it) => set.has(it.name)).reduce((n, it) => n + it.count, 0);
}

async function equip(bot, names) {
  const items = bot.inventory.items();
  for (const name of names) {
    const item = items.find((it) => it.name === name);
    if (!item) continue;
    try {
      await bot.equip(item, "hand");
      return item.name;
    } catch {
      continue;
    }
  }
  return null;
}

function blocksNamed(bot, names, distance, count) {
  const ids = new Set(names);
  const positions = bot.findBlocks({
    matching: (block) => block && ids.has(block.name),
    maxDistance: distance,
    count,
  });
  return positions.map((p) => bot.blockAt(p)).filter(Boolean);
}

function isNearPlayerBuild(bot, pos) {
  for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
    const n = bot.blockAt(pos.offset(dx, dy, dz));
    if (!n) continue;
    if (
      n.name.endsWith("_planks") ||
      n.name.endsWith("_door") ||
      n.name.endsWith("_bed") ||
      n.name.endsWith("_stairs") ||
      n.name === "chest" ||
      n.name === "glass" ||
      n.name === "glass_pane" ||
      n.name === "torch" ||
      n.name === "wall_torch"
    ) {
      return true;
    }
  }
  return false;
}

async function collectNearbyDrops(bot, radius = 5, maxItems = 4) {
  const drops = Object.values(bot.entities || {})
    .filter((e) => (e.name === "item" || e.displayName === "Item") && e.position && bot.entity.position.distanceTo(e.position) <= radius)
    .sort((a, b) => bot.entity.position.distanceTo(a.position) - bot.entity.position.distanceTo(b.position))
    .slice(0, maxItems);

  for (const drop of drops) {
    if (!drop.isValid) continue;
    try {
      await bot.pathfinder.goto(new goals.GoalNear(drop.position.x, drop.position.y, drop.position.z, 0.8));
      await sleep(120);
    } catch { /* unreachable drop */ }
  }
}

async function gather(bot, names, toolNames, distance, want, signal, protectBuilds = false) {
  await equip(bot, toolNames);
  let dug = 0;
  const tried = new Set();
  const maxAttempts = Math.max(want * 2 + 4, 14);

  for (let attempt = 0; attempt < maxAttempts && dug < want && signal(); attempt++) {
    const found = blocksNamed(bot, names, distance, 28)
      .filter((b) => {
        const key = `${b.position.x},${b.position.y},${b.position.z}`;
        if (tried.has(key)) return false;
        if (protectBuilds && isNearPlayerBuild(bot, b.position)) return false;
        return bot.entity.position.distanceTo(b.position) < Math.max(distance + 8, 40);
      })
      .sort((a, b) => bot.entity.position.distanceTo(a.position) - bot.entity.position.distanceTo(b.position));

    const block = found[0];
    if (!block) break;
    const key = `${block.position.x},${block.position.y},${block.position.z}`;
    tried.add(key);

    const dist = bot.entity.position.distanceTo(block.position);
    if (dist > 4.2) {
      try {
        await bot.pathfinder.goto(new goals.GoalNear(block.position.x, block.position.y, block.position.z, 3));
      } catch {
        continue;
      }
    }
    if (!signal()) break;
    const fresh = bot.blockAt(block.position);
    if (!fresh || !names.includes(fresh.name)) continue;
    if (bot.entity.position.distanceTo(fresh.position) > 5.0) continue;

    try {
      bot.pathfinder.setGoal(null);
      await equip(bot, toolNames);
      await bot.dig(fresh);
      dug++;
      if (dug % 2 === 0 || dug === want) {
        await collectNearbyDrops(bot, 4.5, 3);
      }
    } catch {
      continue;
    }
  }
  await collectNearbyDrops(bot, 5.5, 5);
  return dug;
}

function botOverlapsBlock(bot, x, y, z) {
  const p = bot.entity.position;
  return (
    p.x + 0.38 > x && p.x - 0.38 < x + 1 &&
    p.z + 0.38 > z && p.z - 0.38 < z + 1 &&
    p.y + 1.85 > y && p.y < y + 1
  );
}

async function stepAwayFrom(bot, x, y, z) {
  const candidates = [
    [2, 0], [-2, 0], [0, 2], [0, -2],
    [2, 2], [-2, 2], [2, -2], [-2, -2],
    [3, 0], [-3, 0], [0, 3], [0, -3],
  ];
  const baseY = Math.floor(bot.entity.position.y);
  for (const [dx, dz] of candidates) {
    const tx = x + dx;
    const tz = z + dz;
    const feet = bot.blockAt(new Vec3(tx, baseY, tz));
    const head = bot.blockAt(new Vec3(tx, baseY + 1, tz));
    const floor = bot.blockAt(new Vec3(tx, baseY - 1, tz));
    if (feet && isReplaceable(feet) && head && isReplaceable(head) && floor && !isReplaceable(floor)) {
      try {
        await bot.pathfinder.goto(new goals.GoalBlock(tx, baseY, tz));
        return true;
      } catch {
        continue;
      }
    }
  }
  return false;
}

export async function placeAt(bot, itemNames, x, y, z) {
  const pos = new Vec3(x, y, z);
  const target = bot.blockAt(pos);
  if (!target) return false;

  if (!isReplaceable(target)) {
    if (itemNames.includes(target.name)) return true;
    return false;
  }

  const item = have(bot, itemNames);
  if (!item) return false;

  if (target.name !== "air" && target.name !== "cave_air" && target.name !== "void_air") {
    try {
      if (bot.entity.position.distanceTo(pos.offset(0.5, 0.5, 0.5)) > 4.2) {
        await bot.pathfinder.goto(new goals.GoalNear(x, y, z, 3));
      }
      bot.pathfinder.setGoal(null);
      await bot.dig(target);
    } catch { /* try placing anyway */ }
  }

  if (botOverlapsBlock(bot, x, y, z)) {
    await stepAwayFrom(bot, x, y, z);
    if (botOverlapsBlock(bot, x, y, z)) return false;
  }

  const faces = [
    [0, -1, 0],
    [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
    [0, 1, 0],
  ];

  for (const [fx, fy, fz] of faces) {
    const ref = bot.blockAt(pos.offset(fx, fy, fz));
    if (!ref || isReplaceable(ref) || ref.boundingBox === "empty") continue;

    const refCenter = ref.position.offset(0.5, 0.5, 0.5);
    if (bot.entity.position.distanceTo(refCenter) > 4.3) {
      try {
        const standY = ref.position.y > bot.entity.position.y + 1.5
          ? Math.floor(bot.entity.position.y)
          : ref.position.y;
        await bot.pathfinder.goto(new goals.GoalNear(ref.position.x, standY, ref.position.z, 2));
      } catch {
        continue;
      }
      if (botOverlapsBlock(bot, x, y, z)) {
        await stepAwayFrom(bot, x, y, z);
      }
    }

    if (bot.entity.position.distanceTo(refCenter) > 4.8) continue;

    try {
      bot.pathfinder.setGoal(null);
      const freshItem = have(bot, itemNames);
      if (!freshItem) return false;
      await bot.equip(freshItem, "hand");
      await bot.placeBlock(ref, new Vec3(-fx, -fy, -fz));
      return true;
    } catch {
      continue;
    }
  }
  return false;
}

/**
 * Properly uses wooden doors, fence gates, and trapdoors!
 */
export async function useDoor(bot, say, mode = "toggle") {
  const door = bot.findBlock({
    matching: (b) => b && (b.name.endsWith("_door") || b.name.endsWith("_fence_gate") || b.name.endsWith("_trapdoor")) && b.name !== "iron_door",
    maxDistance: 12,
  });
  if (!door) {
    say("Ich seh hier keine Holztür in der Nähe!", true);
    return { used: false, reason: "no_door" };
  }

  if (bot.entity.position.distanceTo(door.position) > 2.8) {
    try {
      await bot.pathfinder.goto(new goals.GoalNear(door.position.x, door.position.y, door.position.z, 2));
    } catch {
      say("Ich komm leider nicht an die Tür ran.", true);
      return { used: false, reason: "no_path" };
    }
  }

  const props = typeof door.getProperties === "function" ? door.getProperties() : {};
  const isOpen = props.open === true || props.open === "true";

  if (mode === "open" && isOpen) {
    say("Die Tür ist schon offen — ich geh durch!", true);
    return { used: true, open: true, changed: false };
  }
  if (mode === "close" && !isOpen) {
    say("Die Tür ist schon zu!", true);
    return { used: true, open: false, changed: false };
  }

  try {
    bot.pathfinder.setGoal(null);
    await bot.activateBlock(door);
    const nowOpen = !isOpen;
    say(nowOpen ? "Tür aufgemacht!" : "Tür zugemacht!", true);
    return { used: true, open: nowOpen, changed: true };
  } catch (err) {
    say("Die Tür klemmt gerade!", true);
    return { used: false, error: err.message };
  }
}

/**
 * Places TNT at a safe spot, ignites it with flint_and_steel, and SPRINTS away to safety!
 * Supports craft + cheatGive fallback when Product Owner authorized cheats.
 */
export async function useTNT(bot, say, signal, opts = {}) {
  const { allowCheat = false } = opts;

  if (!have(bot, ["tnt"])) {
    await craftSmart(bot, say, "tnt", { allowCheat, silent: true });
  }
  if (!have(bot, ["flint_and_steel", "fire_charge"])) {
    await craftSmart(bot, say, "feuerzeug", { allowCheat, silent: true });
  }

  if (!have(bot, ["tnt"])) {
    say("Ich hab kein TNT dabei! Gib mir TNT (oder Schwarzpulver + Sand), dann spreng ich los!", true);
    return { detonated: false, reason: "no_tnt" };
  }
  if (!have(bot, ["flint_and_steel", "fire_charge"])) {
    say("Ich hab TNT, aber kein Feuerzeug zum Anzünden! Gib mir ein Feuerzeug.", true);
    return { detonated: false, reason: "no_igniter" };
  }

  // Pick a clear spot 2..4 blocks away from bot (prefer away from player structures)
  const base = bot.entity.position.floored();
  const candidates = [
    [3, 0], [-3, 0], [0, 3], [0, -3],
    [2, 0], [-2, 0], [0, 2], [0, -2],
    [2, 2], [-2, 2], [2, -2], [-2, -2],
  ];
  let spot = null;
  for (const [dx, dz] of candidates) {
    const p = base.offset(dx, 0, dz);
    const target = bot.blockAt(p);
    const floor = bot.blockAt(p.offset(0, -1, 0));
    if (!target || !isReplaceable(target) || !floor || isReplaceable(floor)) continue;
    if (isNearPlayerBuild(bot, p)) continue;
    spot = p;
    break;
  }
  // Fallback: even if near blocks, use any open 2-block-away spot
  if (!spot) {
    for (const [dx, dz] of candidates) {
      const p = base.offset(dx, 0, dz);
      const target = bot.blockAt(p);
      const floor = bot.blockAt(p.offset(0, -1, 0));
      if (target && isReplaceable(target) && floor && !isReplaceable(floor)) {
        spot = p;
        break;
      }
    }
  }
  if (!spot) {
    say("Hier ist kein freier Platz für TNT!", true);
    return { detonated: false, reason: "no_spot" };
  }

  const placed = await placeAt(bot, ["tnt"], spot.x, spot.y, spot.z);
  if (!placed) {
    say("Ich konnte das TNT dort leider nicht platzieren.", true);
    return { detonated: false, reason: "place_failed" };
  }

  const tntBlock = bot.blockAt(spot);
  const igniter = have(bot, ["flint_and_steel", "fire_charge"]);
  try {
    await bot.equip(igniter, "hand");
    say("ACHTUNG! TNT gezündet — ALLE IN DECKUNG!", true);
    await bot.activateBlock(tntBlock);
  } catch (err) {
    say("Das Feuerzeug wollte das TNT gerade nicht anzünden!", true);
    return { detonated: false, error: err.message };
  }

  // Sprint 12 blocks away from the TNT immediately!
  const fleeDirX = bot.entity.position.x - (spot.x + 0.5);
  const fleeDirZ = bot.entity.position.z - (spot.z + 0.5);
  const len = Math.hypot(fleeDirX, fleeDirZ) || 1;
  const safeX = Math.round(spot.x + (fleeDirX / len) * 13);
  const safeZ = Math.round(spot.z + (fleeDirZ / len) * 13);
  try {
    if (goals.GoalInvert && goals.GoalNear) {
      bot.pathfinder.setGoal(new goals.GoalInvert(new goals.GoalNear(spot.x, spot.y, spot.z, 12)), false);
    } else {
      bot.pathfinder.setGoal(new goals.GoalNear(safeX, spot.y, safeZ, 2), false);
    }
  } catch { /* ignore */ }

  // Wait out the 4-second fuse while sprinting away
  const fuseEnd = Date.now() + 4300;
  while (Date.now() < fuseEnd && signal()) {
    await sleep(250);
  }
  bot.pathfinder.setGoal(null);
  say("BUMM! Alle noch heile?", true);
  return { detonated: true, at: { x: spot.x, y: spot.y, z: spot.z } };
}

/**
 * Eats carried food when asked ("iss ein brot", "iss etwas").
 */
export async function eatNow(bot, say, opts = {}) {
  const { preferred = null, allowCheat = false } = opts;
  let item = preferred ? have(bot, [preferred]) : null;
  if (!item) item = have(bot, FOOD);
  if (!item && allowCheat) {
    const cheatFood = preferred || "bread";
    if (await cheatGive(bot, cheatFood, 4)) {
      item = have(bot, [cheatFood]);
    }
  }
  if (!item) {
    say("Ich hab gerade nichts zu essen im Rucksack — wirf mir gern ein Brot hin!", true);
    return { ate: false, reason: "no_food" };
  }
  if ((bot.food ?? 20) >= 20) {
    say(`Ich bin schon pappsatt (20/20)! Das ${germanName(item.name)} heb ich mir für gleich auf.`, true);
    return { ate: false, reason: "full", have: item.name };
  }
  try {
    await bot.equip(item, "hand");
    await bot.consume();
    say(`Lecker! Hab ${germanName(item.name)} gegessen!`, true);
    return { ate: true, item: item.name };
  } catch {
    say(`Ich hab ${germanName(item.name)} dabei, aber bin wohl schon satt genug!`, true);
    return { ate: false, reason: "consume_failed" };
  }
}

export async function chopWood(bot, say, signal) {
  const axe = await equip(bot, AXES);
  say(axe ? "Ich hacke Holz für uns!" : "Ich hab keine Axt, also hacke ich mit der Hand!", true);
  const before = countOf(bot, LOGS);
  const n = await gather(bot, LOGS, AXES, 36, 14, signal, true);
  const after = countOf(bot, LOGS);
  const gained = Math.max(0, after - before);
  say(
    after
      ? `Fertig! ${gained ? `+${gained} neu, ` : ""}insgesamt ${after} Holz im Rucksack.`
      : "Ich seh leider keinen Baum in der Nähe.",
    true
  );
  return { chopped: n, gained, got: after };
}

export async function mineStone(bot, say, signal, target = "any", opts = {}) {
  let pick = await equip(bot, PICKS);
  if (!pick) {
    await kitUp(bot, say, true);
    pick = await equip(bot, PICKS);
  }
  if (!pick && opts.allowCheat) {
    await cheatGive(bot, "iron_pickaxe", 1);
    pick = await equip(bot, PICKS);
  }
  if (!pick) {
    say("Ich brauche erst eine Spitzhacke! Gib mir eine oder etwas Holz.", true);
    return { got: 0, reason: "no_pickaxe" };
  }

  const targetMap = {
    coal: { blocks: ["coal_ore", "deepslate_coal_ore"], label: "Kohle" },
    iron: { blocks: ["iron_ore", "deepslate_iron_ore"], label: "Eisen" },
    diamond: { blocks: ["diamond_ore", "deepslate_diamond_ore"], label: "Diamanten" },
    copper: { blocks: ["copper_ore", "deepslate_copper_ore"], label: "Kupfer" },
    gold: { blocks: ["gold_ore", "deepslate_gold_ore"], label: "Gold" },
    stone: { blocks: ["stone", "deepslate", "andesite", "diorite", "granite"], label: "Stein" },
    any: { blocks: ORES, label: "Erz und Stein" },
  };
  const spec = targetMap[target] || targetMap.any;

  say(`Ich suche und baue ${spec.label} ab!`, true);

  const beforeStone = countOf(bot, COBBLE);
  const beforeOre = countOf(bot, ORE_DROPS);

  const wantCount = opts.count || (target === "stone" ? 16 : 10);
  let dug = 0;
  if (target === "any") {
    dug += await gather(bot, ORES, PICKS, 28, Math.min(wantCount, 12), signal, false);
    if (signal()) dug += await gather(bot, ["stone", "deepslate", "andesite", "diorite", "granite"], PICKS, 24, wantCount, signal, true);
  } else {
    dug += await gather(bot, spec.blocks, PICKS, 36, wantCount, signal, target === "stone");
  }

  const gainedStone = Math.max(0, countOf(bot, COBBLE) - beforeStone);
  const gainedOre = Math.max(0, countOf(bot, ORE_DROPS) - beforeOre);
  const totalGot = gainedStone + gainedOre;

  if (dug === 0) {
    say(
      target === "stone" || target === "any"
        ? "Hier oben ist kaum freier Stein — soll ich eine Treppe runtergraben?"
        : `Ich seh hier oben leider kein ${spec.label}. Sag 'grabe runter', dann suche ich tief unten!`,
      true
    );
  } else {
    say(
      totalGot
        ? `Fertig! ${dug} Blöcke abgebaut (${gainedOre ? `${gainedOre} Erz, ` : ""}${gainedStone} Stein eingesammelt).`
        : `${dug} Blöcke abgebaut!`,
      true
    );
  }
  return { dug, gainedOre, gainedStone, got: totalGot || dug };
}

export async function shareFood(bot, say, username) {
  return giveItem(bot, say, username, "food", false);
}

/**
 * Walks to the requesting player, looks at them, and drops the requested item(s)!
 * When giveAll=true (e.g. "gib mir all dein holz"), drops ALL matching stacks.
 */
export async function giveItem(bot, say, username, query = "loot", giveAll = false) {
  const pools = {
    pickaxe: PICKS,
    axe: AXES,
    sword: SWORDS,
    shovel: SHOVELS,
    wood: [...LOGS, ...PLANKS],
    coal: ["coal", "charcoal"],
    iron: ["raw_iron", "iron_ingot", "iron_ore"],
    copper: ["raw_copper", "copper_ingot", "copper_ore"],
    diamond: ["diamond"],
    ore: [...ORE_DROPS, ...ORES],
    stone: ["cobblestone", "cobbled_deepslate", "stone", "deepslate"],
    food: FOOD,
    torch: ["torch"],
    tnt: ["tnt"],
    boat: ["oak_boat", "spruce_boat", "birch_boat", "jungle_boat", "acacia_boat", "dark_oak_boat", "cherry_boat", "mangrove_boat", "bamboo_raft"],
    bucket: ["water_bucket", "bucket", "lava_bucket"],
    loot: [...ORE_DROPS, ...LOGS, ...PLANKS, "cobblestone", "cobbled_deepslate", ...FOOD],
  };

  const candidates = new Set(pools[query] || pools.loot);
  const matching = bot.inventory.items().filter((it) => candidates.has(it.name));
  if (!matching.length) {
    const label = {
      pickaxe: "keine Spitzhacke",
      axe: "keine Axt",
      sword: "kein Schwert",
      shovel: "keine Schaufel",
      wood: "kein Holz",
      coal: "keine Kohle",
      iron: "kein Eisen",
      copper: "kein Kupfer",
      diamond: "keine Diamanten",
      ore: "kein Erz",
      stone: "keinen Stein",
      food: "kein Essen",
      torch: "keine Fackeln",
      tnt: "kein TNT",
      loot: "nichts zum Abgeben",
    }[query] || "das gerade nicht";
    say(`Tut mir leid ${username}, ich hab leider ${label} dabei!`, true);
    return { given: 0, item: null };
  }

  const player = bot.players[username]?.entity;
  if (player) {
    try {
      if (bot.entity.position.distanceTo(player.position) > 3.2) {
        await bot.pathfinder.goto(new goals.GoalNear(player.position.x, player.position.y, player.position.z, 2));
      }
      if (typeof bot.lookAt === "function") {
        await bot.lookAt(player.position.offset(0, 1.4, 0), true);
      }
    } catch { /* toss from here */ }
  }

  const toToss = giveAll ? matching : [matching[0]];
  let totalGiven = 0;
  const givenNames = [];
  for (const item of toToss) {
    const isTool = PICKS.concat(AXES, SWORDS, SHOVELS).includes(item.name);
    const amount = isTool ? 1 : query === "food" && !giveAll ? Math.min(8, item.count) : item.count;
    try {
      await bot.toss(item.type, null, amount);
      totalGiven += amount;
      givenNames.push(`${amount}x ${germanName(item.name)}`);
    } catch { /* skip */ }
  }

  if (totalGiven > 0) {
    say(`Hier ${username}, ${givenNames.slice(0, 3).join(", ")} für dich!`, true);
    return { given: totalGiven, item: matching[0].name, items: givenNames };
  }
  say(`Huch, ich konnte das gerade nicht werfen.`, true);
  return { given: 0 };
}

export async function pickupItems(bot, say, signal) {
  const drops = Object.values(bot.entities || {})
    .filter((e) => (e.name === "item" || e.displayName === "Item") && e.position && bot.entity.position.distanceTo(e.position) <= 18)
    .sort((a, b) => bot.entity.position.distanceTo(a.position) - bot.entity.position.distanceTo(b.position))
    .slice(0, 8);

  if (!drops.length) {
    say("Ich seh hier keine Sachen auf dem Boden liegen.", true);
    return { picked: [] };
  }

  const before = inventoryCounts(bot);
  say("Ich lauf hin und heb es auf!", true);

  for (const drop of drops) {
    if (!signal() || !drop.isValid) break;
    try {
      await bot.pathfinder.goto(new goals.GoalNear(drop.position.x, drop.position.y, drop.position.z, 0.7));
      await sleep(180);
    } catch { /* next drop */ }
  }

  const after = inventoryCounts(bot);
  const picked = [];
  for (const [name, cnt] of after.entries()) {
    const diff = cnt - (before.get(name) || 0);
    if (diff > 0) picked.push(`${diff} ${germanName(name)}`);
  }

  // Auto-equip any armor picked up!
  await equipArmor(bot, say, { silent: true });

  if (picked.length) {
    say(`Hab ich aufgehoben: ${picked.join(", ")}! Danke!`, true);
  } else {
    say("Ich war dort, aber es lag nichts mehr da (oder mein Rucksack ist voll).", true);
  }
  return { picked };
}

export async function smeltItems(bot, say) {
  const furnaceBlock = bot.findBlock({
    matching: (b) => b && (b.name === "furnace" || b.name === "blast_furnace" || b.name === "smoker"),
    maxDistance: 16,
  });
  if (!furnaceBlock) {
    say("Ich seh keinen Ofen in der Nähe! Stell einen hin, dann schmelze ich gern.", true);
    return { smelted: false, reason: "no_furnace" };
  }

  if (bot.entity.position.distanceTo(furnaceBlock.position) > 3.5) {
    try {
      await bot.pathfinder.goto(new goals.GoalNear(furnaceBlock.position.x, furnaceBlock.position.y, furnaceBlock.position.z, 2));
    } catch {
      say("Ich komm leider nicht an den Ofen ran.", true);
      return { smelted: false, reason: "no_path" };
    }
  }

  let furnace;
  try {
    furnace = await bot.openFurnace(furnaceBlock);
  } catch (err) {
    say("Der Ofen geht gerade nicht auf.", true);
    return { smelted: false, error: err.message };
  }

  let took = null;
  let loadedInput = null;
  let loadedFuel = null;
  try {
    const out = furnace.outputItem?.();
    if (out) {
      await furnace.takeOutput();
      took = `${out.count} ${germanName(out.name)}`;
    }
    const input = have(bot, SMELTABLE);
    const fuel = have(bot, FUEL);
    if (input) {
      await furnace.putInput(input.type, null, input.count);
      loadedInput = `${input.count} ${germanName(input.name)}`;
    }
    if (fuel && !furnace.fuelItem?.()) {
      const fuelAmt = Math.min(fuel.count, 8);
      await furnace.putFuel(fuel.type, null, fuelAmt);
      loadedFuel = `${fuelAmt} ${germanName(fuel.name)}`;
    }
  } catch { /* slot occupied */ } finally {
    try { furnace.close(); } catch { /* ignore */ }
  }

  if (loadedInput) {
    say(
      loadedFuel
        ? `Läuft! Ich schmelze ${loadedInput} mit ${loadedFuel} im Ofen.`
        : `Hab ${loadedInput} in den Ofen gelegt — fehlt nur noch Kohle oder Holz als Brennstoff!`,
      true
    );
    return { smelted: true, loadedInput, loadedFuel, took };
  }
  if (took) {
    say(`Ich hab ${took} aus dem Ofen geholt!`, true);
    return { smelted: true, took };
  }
  say("Ich hab gerade kein Roherz, Sand oder rohes Fleisch zum Schmelzen dabei.", true);
  return { smelted: false, reason: "nothing_to_smelt" };
}

export async function throwSnowball(bot, say, username, opts = {}) {
  const { allowCheat = false, shout = null, count: wantCount = 2 } = opts;
  let ball = have(bot, ["snowball"]);
  if (!ball && allowCheat) {
    await cheatGive(bot, "snowball", 16);
    ball = have(bot, ["snowball"]);
  }
  if (!ball) {
    say(`Ich hab leider keine Schneebälle, ${username}! Wirf mir welche hin, dann mach ich mit!`, true);
    return { thrown: 0 };
  }
  const player = bot.players?.[username]?.entity;
  let thrown = 0;
  try {
    if (shout) say(shout, true);
    await bot.equip(ball, "hand");
    const count = Math.min(wantCount, ball.count);
    for (let i = 0; i < count; i++) {
      if (player && typeof bot.lookAt === "function") {
        const dist = bot.entity.position.distanceTo(player.position);
        // Compensate slightly upward for projectile arc!
        await bot.lookAt(player.position.offset(0, 1.45 + dist * 0.04, 0), true);
      }
      bot.activateItem();
      if (typeof bot.deactivateItem === "function") bot.deactivateItem();
      thrown++;
      await sleep(260);
    }
    if (!shout) say(`Achtung ${username}, Schneeball-Alarm!`, true);
  } catch {
    say("Der Schneeball ist mir aus der Hand gerutscht!", true);
  }
  return { thrown };
}

/**
 * Equips bow + arrows, aims at nearest hostile (with gravity arc compensation),
 * charges for 950ms, and fires!
 */
export async function shootBow(bot, say, username, hostiles, opts = {}) {
  const { allowCheat = false } = opts;
  let bow = have(bot, ["bow"]);
  if (!bow) {
    await craftSmart(bot, say, "bogen", { allowCheat, silent: true });
    bow = have(bot, ["bow"]);
  }
  let arrow = have(bot, ["arrow", "spectral_arrow", "tipped_arrow"]);
  if (!arrow && allowCheat) {
    await cheatGive(bot, "arrow", 16);
    arrow = have(bot, ["arrow", "spectral_arrow", "tipped_arrow"]);
  }
  if (!bow) {
    say("Ich hab keinen Bogen dabei! Gib mir einen Bogen oder 3 Stöcke + 3 Fäden.", true);
    return { shot: false, reason: "no_bow" };
  }
  if (!arrow) {
    say("Ich hab keine Pfeile für meinen Bogen!", true);
    return { shot: false, reason: "no_arrows" };
  }

  // Pick nearest hostile within 24 blocks, else aim safely slightly ahead
  let target = null;
  let bestD = 24;
  for (const ent of Object.values(bot.entities || {})) {
    if (!hostiles?.has?.(ent.name)) continue;
    const d = bot.entity.position.distanceTo(ent.position);
    if (d < bestD) { bestD = d; target = ent; }
  }

  try {
    bot.pathfinder?.setGoal?.(null);
    await bot.equip(bow, "hand");
    if (target && typeof bot.lookAt === "function") {
      const arcBoost = Math.min(2.2, bestD * 0.06);
      await bot.lookAt(target.position.offset(0, 1.2 + arcBoost, 0), true);
    }
    bot.activateItem();
    await sleep(950); // Full bow draw!
    if (typeof bot.deactivateItem === "function") bot.deactivateItem();
    say(
      target
        ? `Pfeil abgeschossen auf ${germanName(target.name)} (${Math.round(bestD)} Blöcke)!`
        : "Zisch! Probeschuss mit dem Bogen abgefeuert!",
      true
    );
    return { shot: true, target: target?.name || null };
  } catch (err) {
    say("Mein Bogen hat gerade geklemmt!", true);
    return { shot: false, error: err.message };
  }
}

/**
 * Mounts the nearest boat / minecart / horse ("ge ins boot", "boot meinte ich")!
 */
export async function mountBoat(bot, say) {
  const boat = Object.values(bot.entities || {})
    .filter((e) => e.position && (/boat|raft|minecart/i.test(e.name || e.displayName || "")))
    .sort((a, b) => bot.entity.position.distanceTo(a.position) - bot.entity.position.distanceTo(b.position))[0];

  if (!boat || bot.entity.position.distanceTo(boat.position) > 18) {
    say("Ich seh leider kein Boot in der Nähe!", true);
    return { mounted: false, reason: "no_boat" };
  }
  if (bot.entity.position.distanceTo(boat.position) > 3.2) {
    try {
      await bot.pathfinder.goto(new goals.GoalNear(boat.position.x, boat.position.y, boat.position.z, 2));
    } catch {
      say("Ich komm leider nicht ans Boot ran.", true);
      return { mounted: false, reason: "no_path" };
    }
  }
  try {
    bot.pathfinder?.setGoal?.(null);
    await bot.mount(boat);
    say("Bin im Boot! Los geht die Fahrt!", true);
    return { mounted: true, vehicle: boat.name };
  } catch (err) {
    say("Ich konnte gerade nicht ins Boot steigen (vielleicht voll?).", true);
    return { mounted: false, error: err.message };
  }
}

export async function dismountBoat(bot, say) {
  try {
    if (typeof bot.dismount === "function") await bot.dismount();
    say("Bin wieder ausgestiegen!", true);
    return { dismounted: true };
  } catch {
    say("Ich sitze gerade gar nicht in einem Boot.", true);
    return { dismounted: false };
  }
}

export function showInventory(bot, say) {
  const summary = inventorySummary(bot, 6);
  say(summary === "leer" ? "Mein Rucksack ist gerade komplett leer." : `Ich hab dabei: ${summary}.`, true);
  return { summary };
}

export async function sleepNow(bot, say, mem) {
  const bed = bot.findBlock({ matching: (b) => b && b.name.endsWith("_bed"), maxDistance: 32 });
  if (!bed) {
    say("Ich seh kein Bett in der Nähe. Wenn du eins aufstellst, leg ich mich hin!", true);
    return { slept: false, reason: "no_bed" };
  }
  if (mem) {
    const p = bed.position;
    mem.bed = { x: p.x, y: p.y, z: p.z };
  }
  if (bot.entity.position.distanceTo(bed.position) > 2.5) {
    try {
      await bot.pathfinder.goto(new goals.GoalNear(bed.position.x, bed.position.y, bed.position.z, 2));
    } catch {
      say("Ich seh das Bett, aber der Weg dahin ist versperrt.", true);
      return { slept: false, error: "no_path" };
    }
  }
  try {
    bot.pathfinder.setGoal(null);
    await bot.sleep(bed);
    say("Gute Nacht! Ich leg mich ins Bett.", true);
    return { slept: true, at: mem?.bed || null };
  } catch (err) {
    const msg = String(err.message || "");
    if (/only sleep at night|thunderstorm/i.test(msg)) {
      say("Es ist noch zu hell — schlafen geht erst nachts oder bei Gewitter!", true);
    } else if (/monster/i.test(msg)) {
      say("Monster sind zu nah am Bett, ich kann noch nicht schlafen!", true);
    } else {
      say("Das Bett ist gerade belegt oder es ist noch nicht dunkel genug.", true);
    }
    return { slept: false, error: msg };
  }
}

export async function placeTorches(bot, say) {
  const torch = have(bot, ["torch"]);
  if (!torch) {
    say("Ich hab keine Fackeln dabei. Mit Kohle und Stöcken kann ich welche bauen!", true);
    return { placed: 0 };
  }
  let placed = 0;
  const pos = bot.entity.position.floored();
  for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
    if (await placeAt(bot, ["torch"], pos.x + dx, pos.y, pos.z + dz)) placed++;
  }
  say(placed ? `${placed} Fackeln stehen — jetzt ist es schön hell!` : "Hier ist gerade kein freier Platz für Fackeln.", true);
  return { placed };
}

export async function tendFarm(bot, say, signal) {
  const grown = blocksNamed(bot, CROPS, 16, 12).filter((b) => (b.metadata ?? 0) >= 7 || b.getProperties?.().age === 7);
  if (grown.length) {
    say("Ich ernte das reife Feld!", true);
    await bot.collectBlock.collect(grown, { ignoreNoPath: true, timeout: 20000 });
  }
  await equip(bot, HOES);
  const dirt = blocksNamed(bot, ["dirt", "grass_block"], 8, 4);
  for (const block of dirt) {
    if (!signal()) break;
    try { await bot.activateBlock(block); } catch { /* not tillable */ }
  }
  const seed = have(bot, ["wheat_seeds", "beetroot_seeds", "carrot", "potato"]);
  if (seed) {
    const soil = blocksNamed(bot, ["farmland"], 8, 6);
    for (const block of soil) {
      const above = bot.blockAt(block.position.offset(0, 1, 0));
      if (above && above.name === "air") {
        try {
          await bot.equip(seed, "hand");
          await bot.placeBlock(block, new Vec3(0, 1, 0));
        } catch { /* skip */ }
      }
    }
    say("Das Feld ist versorgt und neu bepflanzt!", true);
  } else if (!grown.length) {
    say("Kein reifes Feld und kein Saatgut in der Nähe.", true);
  }
  return { harvested: grown.length };
}

export async function craftBasics(bot, say, opts = {}) {
  const res = await kitUp(bot, say, false);
  if (res.made?.length) return res;
  return await craftSmart(bot, say, "fackeln", opts);
}

export async function stashChest(bot, say, mem) {
  const chest = bot.findBlock({ matching: (b) => b && (b.name === "chest" || b.name === "barrel"), maxDistance: 18 });
  if (!chest) {
    say("Ich seh keine Kiste in der Nähe!", true);
    return { stored: 0 };
  }
  if (bot.entity.position.distanceTo(chest.position) > 3.5) {
    try {
      await bot.pathfinder.goto(new goals.GoalNear(chest.position.x, chest.position.y, chest.position.z, 2));
    } catch {
      say("Ich komm leider nicht an die Kiste ran.", true);
      return { stored: 0 };
    }
  }
  let window;
  try {
    window = await bot.openContainer(chest);
  } catch {
    say("Die Kiste geht gerade nicht auf.", true);
    return { stored: 0 };
  }
  const keep = new Set([...AXES, ...PICKS, ...SHOVELS, ...HOES, ...SWORDS, ...FOOD, "torch", "shield", "bow", "arrow", "tnt", "flint_and_steel"]);
  const storable = new Set([...LOGS, ...PLANKS, ...COBBLE, ...ORES, ...ORE_DROPS, "dirt", "gravel", "sand", "flint"]);
  let stored = 0;
  for (const item of bot.inventory.items()) {
    if (keep.has(item.name)) continue;
    if (!storable.has(item.name)) continue;
    const amt = item.count;
    try {
      await window.deposit(item.type, null, amt);
      stored += amt;
    } catch { /* chest full */ }
  }
  window.close();
  if (mem) mem.chest = { x: chest.position.x, y: chest.position.y, z: chest.position.z };
  say(stored ? `Erledigt! ${stored} Sachen in die Kiste gelegt.` : "Ich hab gerade nichts zum Einlagern dabei.", true);
  return { stored, at: { x: chest.position.x, y: chest.position.y, z: chest.position.z } };
}

export async function fightNear(bot, say, hostiles, signal = () => true) {
  // Ensure armor & shield equipped before combat!
  await equipArmor(bot, say, { silent: true }).catch(() => {});
  const findTarget = () => {
    let target = null;
    let best = 16;
    for (const ent of Object.values(bot.entities)) {
      if (!hostiles.has(ent.name)) continue;
      const d = bot.entity.position.distanceTo(ent.position);
      if (d < best) { best = d; target = ent; }
    }
    return target;
  };

  let target = findTarget();
  if (!target) {
    say("Alles sicher hier — kein Monster in der Nähe!", true);
    return { fought: false };
  }

  // Fear instinct: never melee a Creeper — back off or shoot with bow!
  if (target.name === "creeper") {
    if (have(bot, ["bow"]) && have(bot, ["arrow"])) {
      return await shootBow(bot, say, bot.username, hostiles, { allowCheat: false });
    }
    say("AAAH, ein Creeper! Bloß weg hier!", true);
    try {
      if (goals.GoalInvert && goals.GoalNear) {
        bot.pathfinder.setGoal(new goals.GoalInvert(new goals.GoalNear(target.position.x, target.position.y, target.position.z, 10)), false);
        await sleep(1600);
        bot.pathfinder.setGoal(null);
      }
    } catch { /* ignore */ }
    return { fought: false, fled: "creeper" };
  }

  // Ranged opening shot with bow if target is 6..16 blocks away!
  const initDist = bot.entity.position.distanceTo(target.position);
  if (initDist >= 6 && have(bot, ["bow"]) && have(bot, ["arrow"])) {
    await shootBow(bot, say, bot.username, hostiles, { allowCheat: false });
  }

  const weapon = (await equip(bot, SWORDS)) || (await equip(bot, AXES));
  const kind = target.name;
  say(weapon ? `Auf zum Kampf gegen ${germanName(kind)}!` : `Kein Schwert, aber ich helf gegen ${germanName(kind)}!`, true);

  let hits = 0;
  const deadline = Date.now() + 14_000;
  while (Date.now() < deadline && signal()) {
    const hp = bot.health ?? 20;
    // Survival & pain instinct: retreat & eat if HP drops to <= 8!
    if (hp <= 8) {
      say(`Au, nur noch ${Math.round(hp / 2)} Herzen — ich geh in Deckung und ess schnell was!`, true);
      if (target?.position && goals.GoalInvert && goals.GoalNear) {
        try {
          bot.pathfinder.setGoal(new goals.GoalInvert(new goals.GoalNear(target.position.x, target.position.y, target.position.z, 10)), false);
          await sleep(1200);
          bot.pathfinder.setGoal(null);
        } catch { /* ignore */ }
      }
      await eatNow(bot, () => {}, { allowCheat: false });
      break;
    }
    if (!target.isValid) {
      target = findTarget();
      if (!target || target.name === "creeper") break;
    }
    const dist = bot.entity.position.distanceTo(target.position);
    if (dist > 18) break;

    if (dist > 2.9) {
      try { bot.pathfinder.setGoal(new goals.GoalFollow(target, 2), true); } catch { /* ignore */ }
      await sleep(220);
      continue;
    }
    bot.pathfinder.setGoal(null);
    if (typeof bot.lookAt === "function") {
      try { await bot.lookAt(target.position.offset(0, 1.0, 0), true); } catch { /* ignore */ }
    }
    try {
      await equip(bot, SWORDS);
      bot.attack(target);
      hits++;
    } catch { /* ignore */ }
    await sleep(600);
  }
  bot.pathfinder.setGoal(null);
  if (!target?.isValid && hits > 0) {
    say(`Geschafft! ${germanName(kind)} ist besiegt!`, true);
  }
  return { fought: hits > 0, hits, kind };
}

export function findBuildSite(bot, size = 5) {
  const base = bot.entity.position.floored();
  let best = null;
  let bestScore = Infinity;

  const offsets = [];
  for (let ox = -9; ox <= 9; ox += 2) {
    for (let oz = -9; oz <= 9; oz += 2) {
      const cx = ox + size / 2;
      const cz = oz + size / 2;
      const dist = Math.hypot(cx, cz);
      if (dist < 2.2 || dist > 11) continue;
      offsets.push([ox, oz, dist]);
    }
  }

  for (const [ox, oz, dist] of offsets) {
    const startX = base.x + ox;
    const startZ = base.z + oz;
    const heights = [];
    let rejected = false;
    let clutter = 0;

    for (let dx = -1; dx <= size && !rejected; dx++) {
      for (let dz = -1; dz <= size && !rejected; dz++) {
        const x = startX + dx;
        const z = startZ + dz;
        let groundY = null;

        for (let y = base.y + 4; y >= base.y - 4; y--) {
          const b = bot.blockAt(new Vec3(x, y, z));
          if (!b) continue;
          if (isPlayerStructureBlock(b.name)) { rejected = true; break; }
          if (b.name.includes("lava") || b.name.includes("water")) {
            if (dx >= 0 && dx < size && dz >= 0 && dz < size) { rejected = true; break; }
          }
          if (groundY === null && !isReplaceable(b) && !b.name.endsWith("_leaves")) {
            groundY = y;
          }
        }
        if (rejected) break;

        if (dx >= 0 && dx < size && dz >= 0 && dz < size) {
          if (groundY === null) { rejected = true; break; }
          const topBlock = bot.blockAt(new Vec3(x, groundY, z));
          if (topBlock && (topBlock.name.endsWith("_log") || topBlock.name.endsWith("_stem"))) {
            rejected = true;
            break;
          }
          heights.push(groundY);
        }
      }
    }

    if (rejected || heights.length !== size * size) continue;

    const sorted = [...heights].sort((a, b) => a - b);
    const groundY = sorted[Math.floor(sorted.length / 2)];
    const wallY = groundY + 1;

    let flatness = 0;
    let solidObstacles = 0;
    for (let i = 0; i < heights.length; i++) {
      const diff = Math.abs(heights[i] - groundY);
      if (diff > 2) { rejected = true; break; }
      flatness += diff * 3;
    }
    if (rejected) continue;

    for (let dx = 0; dx < size && !rejected; dx++) {
      for (let dz = 0; dz < size && !rejected; dz++) {
        for (let dy = 0; dy <= 3; dy++) {
          const b = bot.blockAt(new Vec3(startX + dx, wallY + dy, startZ + dz));
          if (!b) continue;
          if (isPlayerStructureBlock(b.name) || b.name.includes("lava") || b.name.includes("water")) {
            rejected = true;
            break;
          }
          if (b.name !== "air" && b.name !== "cave_air" && b.name !== "void_air") {
            if (isReplaceable(b)) clutter += 0.3;
            else solidObstacles += 2;
          }
        }
      }
    }
    if (rejected || solidObstacles > 10) continue;

    const score = flatness + solidObstacles * 2 + clutter + dist * 0.5;
    if (score < bestScore) {
      bestScore = score;
      best = new Vec3(startX, wallY, startZ);
    }
  }
  return best;
}

export function perimeterCoords(size) {
  const coords = [];
  for (let x = 0; x < size; x++) coords.push([x, 0]);
  for (let z = 1; z < size; z++) coords.push([size - 1, z]);
  for (let x = size - 2; x >= 0; x--) coords.push([x, size - 1]);
  for (let z = size - 2; z >= 1; z--) coords.push([0, z]);
  return coords;
}

async function craftAllNeededPlanks(bot, targetTotal = 80) {
  for (const logName of LOGS) {
    if (countOf(bot, BUILD_BLOCKS) >= targetTotal) break;
    const item = bot.inventory.items().find((it) => it.name === logName);
    if (!item) continue;
    const plankName = logName.replace(/_log$|_stem$/, "_planks");
    const id = bot.registry?.itemsByName?.[plankName]?.id;
    if (!id) continue;
    const recipes = bot.recipesFor(id, null, 1, null);
    if (!recipes?.length) continue;
    const neededLogs = Math.min(item.count, Math.ceil((targetTotal - countOf(bot, PLANKS)) / 4));
    if (neededLogs <= 0) continue;
    try { await bot.craft(recipes[0], neededLogs, null); } catch { /* ignore */ }
  }
}

export async function buildHut(bot, say, signal, mem, opts = {}) {
  await craftAllNeededPlanks(bot, 80);

  let totalBlocks = countOf(bot, BUILD_BLOCKS);
  if (totalBlocks < 36 && opts.allowCheat) {
    if (await cheatGive(bot, "oak_planks", 64)) {
      await cheatGive(bot, "oak_door", 1);
      totalBlocks = countOf(bot, BUILD_BLOCKS);
    }
  }

  if (totalBlocks < 36) {
    say(
      totalBlocks === 0
        ? "Ich hab kein Baumaterial dabei! Gib mir Holz oder Bretter (mindestens 9 Stämme / 36 Bretter), dann bau ich sofort."
        : `Ich hab erst ${totalBlocks} Baublöcke — für eine gemütliche Hütte mit Dach brauch ich mindestens 36!`,
      true
    );
    return { placed: 0, at: null, reason: "no_material", have: totalBlocks };
  }

  const size = totalBlocks >= 64 ? 5 : 4;
  const origin = findBuildSite(bot, size);
  if (!origin) {
    say("Hier ist kein ebener freier Platz ohne Wasser oder andere Bauten. Komm mit auf eine flache Wiese!", true);
    return { placed: 0, at: null, reason: "no_site" };
  }

  say(`Super Platz gefunden! Ich baue hier eine ${size}x${size}-Hütte mit Dach und Tür.`, true);

  const prevMovements = bot.pathfinder?.movements;
  if (bot.pathfinder && Movements && bot.registry) {
    try {
      const buildMove = new Movements(bot);
      buildMove.canDig = false;
      buildMove.canOpenDoors = true;
      buildMove.allowSprinting = false;
      bot.pathfinder.setMovements(buildMove);
    } catch { /* ignore */ }
  }

  let placed = 0;
  const doorX = Math.floor(size / 2);
  const doorZ = size - 1;
  const mid = Math.floor(size / 2);
  const wallPalette = [...PLANKS, "cobblestone", "cobbled_deepslate", "stone_bricks", ...LOGS];
  const floorPalette = ["cobblestone", "cobbled_deepslate", ...PLANKS, ...LOGS];

  try {
    // Phase 0: Clear vegetation & small bumps
    for (let dx = 0; dx < size && signal(); dx++) {
      for (let dz = 0; dz < size && signal(); dz++) {
        for (let dy = 0; dy <= 2 && signal(); dy++) {
          const p = new Vec3(origin.x + dx, origin.y + dy, origin.z + dz);
          const b = bot.blockAt(p);
          if (!b || b.name === "air" || b.name === "cave_air" || b.name === "void_air") continue;
          if (isPlayerStructureBlock(b.name)) continue;
          if (isReplaceable(b) || ["dirt", "grass_block", "sand", "gravel"].includes(b.name)) {
            if (bot.entity.position.distanceTo(p.offset(0.5, 0.5, 0.5)) > 4.2) {
              try { await bot.pathfinder.goto(new goals.GoalNear(p.x, p.y, p.z, 3)); } catch { continue; }
            }
            try { bot.pathfinder.setGoal(null); await bot.dig(b); } catch { /* skip */ }
          }
        }
      }
    }

    // Phase 1: Solidify floor
    for (let dx = 0; dx < size && signal(); dx++) {
      for (let dz = 0; dz < size && signal(); dz++) {
        const floorPos = new Vec3(origin.x + dx, origin.y - 1, origin.z + dz);
        const existing = bot.blockAt(floorPos);
        if (existing && isReplaceable(existing)) {
          if (await placeAt(bot, floorPalette, floorPos.x, floorPos.y, floorPos.z)) placed++;
        }
      }
    }

    // Phase 2: Clockwise 3-high walls
    const ring = perimeterCoords(size);
    const windowSpots = size >= 5 ? [[0, mid], [size - 1, mid]] : [];

    for (let y = 0; y < 3 && signal(); y++) {
      for (const [dx, dz] of ring) {
        if (!signal()) break;
        if (dx === doorX && dz === doorZ && y < 2) continue;
        const isWindow = y === 1 && windowSpots.some(([wx, wz]) => wx === dx && wz === dz);
        if (isWindow) {
          if (have(bot, ["glass_pane", "glass"])) {
            if (await placeAt(bot, ["glass_pane", "glass"], origin.x + dx, origin.y + y, origin.z + dz)) placed++;
          }
          continue;
        }
        if (await placeAt(bot, wallPalette, origin.x + dx, origin.y + y, origin.z + dz)) placed++;
      }
    }

    // Step outside front doorway before roof
    try {
      await bot.pathfinder.goto(new goals.GoalNear(origin.x + doorX, origin.y, origin.z + size + 1, 1));
    } catch { /* ok */ }

    // Phase 3: Roof at y = 3
    for (const [dx, dz] of perimeterCoords(size)) {
      if (!signal()) break;
      if (await placeAt(bot, wallPalette, origin.x + dx, origin.y + 3, origin.z + dz)) placed++;
    }
    for (let dx = 1; dx < size - 1 && signal(); dx++) {
      for (let dz = 1; dz < size - 1 && signal(); dz++) {
        if (await placeAt(bot, wallPalette, origin.x + dx, origin.y + 3, origin.z + dz)) placed++;
      }
    }

    // Phase 4: Furnishings + wooden door in the doorway!
    if (signal() && have(bot, ["torch"])) {
      if (await placeAt(bot, ["torch"], origin.x + 1, origin.y, origin.z + 1)) placed++;
    }
    if (signal() && have(bot, ["crafting_table"])) {
      if (await placeAt(bot, ["crafting_table"], origin.x + size - 2, origin.y, origin.z + 1)) placed++;
    }
    if (signal() && have(bot, ["chest"])) {
      if (await placeAt(bot, ["chest"], origin.x + 1, origin.y, origin.z + size - 2)) {
        placed++;
        if (mem) mem.chest = { x: origin.x + 1, y: origin.y, z: origin.z + size - 2 };
      }
    }
    if (signal() && have(bot, DOORS)) {
      // Place door from outside the doorway
      if (await placeAt(bot, DOORS, origin.x + doorX, origin.y, origin.z + doorZ)) placed++;
    }
  } finally {
    if (prevMovements && bot.pathfinder) {
      try { bot.pathfinder.setMovements(prevMovements); } catch { /* ignore */ }
    }
  }

  const at = placed >= 10 ? { x: origin.x, y: origin.y, z: origin.z, size } : null;
  if (placed >= 25) {
    say(`Mein Haus steht! ${placed} Blöcke mit Dach bei ${origin.x} ${origin.y} ${origin.z} — komm gern rein!`, true);
  } else if (placed > 0) {
    say(`Ich hab ${placed} Blöcke gesetzt — für den Rest fehlt mir noch Holz oder Stein!`, true);
  } else {
    say("Hier ließen sich leider keine Blöcke setzen. Lass uns eine freie flache Stelle suchen!", true);
  }

  return { placed, at, size, reason: placed >= 10 ? "built" : "nothing_placed" };
}

export const STORY = [
  "Ich heiße MinoBotto, der Bot-Father! Ich bin im Gras aufgewacht und mag Abenteuer mit euch.",
  "Einen Namen hatte ich nicht, also hab ich mir selbst einen gegeben, damit ihr mich rufen könnt.",
  "Ich will kein Diener sein, sondern euer Nachbar, Kumpel und Chef der Kinderbots!",
  "Ich kann Rüstung anziehen, Türen öffnen, craften, graben, Häuser bauen und sogar TNT zünden!",
  "Vor Creepern und Dunkelheit hab ich Respekt — Fackeln und Eisenrüstung helfen da super!",
  "Sag einfach 'ruf Kinderbots', dann hol ich meine Helfer MinoHolz, MinoGraber und MinoWache!",
  "Eure Bauwerke mache ich niemals absichtlich kaputt — was ein Kind gebaut hat, bleibt stehen!",
  "Wenn ihr mich ruft, bin ich sofort da — ob Holz hacken, Graben, Kämpfen oder Schneeballschlacht!",
];

export const BIO = "Ich bin MinoBotto, der Bot-Father und euer freundlicher Minecraft-Kumpel. Ich kann Rüstung anziehen, Türen öffnen, craften, TNT zünden, graben, Häuser bauen und Kinderbots als Helfer rufen.";
