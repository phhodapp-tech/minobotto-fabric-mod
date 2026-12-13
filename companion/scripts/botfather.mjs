/**
 * MinoBotto Bot Father — spawns, coordinates, and dismisses lightweight Kinderbots!
 * Child bots use ZERO LLM tokens (no Ollama calls); Bot Father translates player
 * chat commands into concrete worker orders across specialized child bots.
 */
import mineflayer from "mineflayer";
import pathfinderPkg from "mineflayer-pathfinder";
import { plugin as collectBlockPlugin } from "mineflayer-collectblock";
import {
  chopWood, mineStone, fightNear, buildHut, giveItem, pickupItems,
  stashChest, useDoor, useTNT, placeAt,
} from "./tasks.mjs";
import { equipArmor, digDown, craftSmart, cheatGive } from "./life.mjs";
import { branchMineExpedition, buildBridge, buildMinecartLine } from "./mining.mjs";

import { SafeMovements as Movements } from "./navigation.mjs";
const { pathfinder, goals } = pathfinderPkg;

/**
 * Standardized Kinderbot Command Catalog (!kb <cmd> or natural German)
 */
export const KINDERBOT_COMMANDS = [
  { cmd: "!kb hilfe", desc: "Zeigt alle Kinderbot-Befehle" },
  { cmd: "!kb liste", desc: "Stellt alle Kinderbots mit Namen & Hobbys vor" },
  { cmd: "!kb rufen [anzahl|name]", desc: "Ruft Kinderbots (oder 'wir brauchen mehr Hilfe')" },
  { cmd: "!kb status", desc: "Zeigt aktive Kinderbots & deren aktuelle Aufgaben" },
  { cmd: "!kb holz", desc: "Holzfäller & Team hacken Holz" },
  { cmd: "!kb mine [erz]", desc: "Bauen Erz/Stein ab" },
  { cmd: "!kb stollen [eisen|diamant]", desc: "Legen bergmännischen Stollen an" },
  { cmd: "!kb bauen", desc: "Baumeister baut ein Haus" },
  { cmd: "!kb brücke", desc: "Bauen eine Brücke mit Geländer" },
  { cmd: "!kb lore", desc: "Bauen eine Lorenbahn mit Minecart" },
  { cmd: "!kb kampf", desc: "Bodyguard & Team bekämpfen Monster" },
  { cmd: "!kb folge [spieler]", desc: "Team folgt Spieler" },
  { cmd: "!kb bleib", desc: "Alle Kinderbots stoppen sofort" },
  { cmd: "!kb tnt", desc: "Sprengmeister zündet TNT sicher" },
  { cmd: "!kb weg", desc: "Alle Kinderbots verabschieden sich" },
];

export const CHILD_ROLES = [
  {
    name: "MinoHolz",
    role: "wood",
    label: "Holzfäller",
    hobby: "liebt hohe Wälder, hackt blitzschnell Stämme und füllt Truhen",
    starterItems: [["iron_axe", 1], ["iron_helmet", 1], ["bread", 8]],
  },
  {
    name: "MinoGraber",
    role: "mine",
    label: "Bergarbeiter",
    hobby: "liebt tiefe Stollen, Schienen und sucht unermüdlich Eisen & Diamanten",
    starterItems: [["iron_pickaxe", 1], ["iron_shovel", 1], ["torch", 16], ["iron_helmet", 1]],
  },
  {
    name: "MinoBauer",
    role: "house",
    label: "Baumeister",
    hobby: "plant schicke Häuser, Brücken und gemütliche Innenräume",
    starterItems: [["oak_planks", 64], ["oak_door", 2], ["torch", 8], ["iron_helmet", 1]],
  },
  {
    name: "MinoWache",
    role: "fight",
    label: "Bodyguard",
    hobby: "trägt glänzende Rüstung, liebt Schild & Schwert und schützt euch vor Monstern",
    starterItems: [["iron_sword", 1], ["iron_helmet", 1], ["iron_chestplate", 1], ["shield", 1]],
  },
  {
    name: "MinoBumm",
    role: "tnt",
    label: "Sprengmeister",
    hobby: "liebt lautes TNT und Feuerwerke — immer mit sicherem Abstand",
    starterItems: [["tnt", 8], ["flint_and_steel", 1], ["iron_helmet", 1], ["iron_boots", 1]],
  },
];

const HOSTILES = new Set([
  "zombie", "skeleton", "spider", "cave_spider", "creeper", "enderman",
  "witch", "pillager", "vindicator", "husk", "stray", "drowned", "phantom",
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class BotFather {
  constructor({ host, port, version, auth = "offline", cheats = true, fatherName = "MinoBotto", maxChildren = 5, onEvent = () => {} }) {
    this.host = host;
    this.port = port;
    this.version = version;
    this.auth = auth;
    this.cheats = cheats;
    this.fatherName = fatherName;
    this.maxChildren = maxChildren;
    this.onEvent = onEvent;
    this.children = new Map(); // name -> { bot, spec, busy, job, timer }
  }

  activeNames() {
    return [...this.children.keys()];
  }

  count() {
    return this.children.size;
  }

  pickNextRole(roleHint = null) {
    if (roleHint) {
      const exact = CHILD_ROLES.find(
        (r) => !this.children.has(r.name) && (r.role === roleHint || r.name.toLowerCase().includes(roleHint.toLowerCase()))
      );
      if (exact) return exact;
    }
    const free = CHILD_ROLES.find((r) => !this.children.has(r.name));
    if (free) return free;
    // Generate numbered helper if all 5 named specialists are already active
    for (let i = 1; i <= 20; i++) {
      const name = `MinoHelfer${i}`;
      if (!this.children.has(name)) {
        return { name, role: "helper", label: "Helfer", starterItems: [["iron_pickaxe", 1], ["iron_helmet", 1]] };
      }
    }
    return null;
  }

  /**
   * Spawns a single lightweight child bot connected to the same LAN server.
   */
  async spawnChild(roleHint = null, followTarget = null) {
    if (this.children.size >= this.maxChildren) {
      return { ok: false, reason: "limit_reached", max: this.maxChildren };
    }
    const spec = this.pickNextRole(roleHint);
    if (!spec) return { ok: false, reason: "no_role" };

    return new Promise((resolve) => {
      let settled = false;
      const done = (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        resolve(res);
      };

      const childBot = mineflayer.createBot({
        host: this.host,
        port: this.port,
        username: spec.name,
        version: this.version,
        auth: this.auth === "microsoft" ? "microsoft" : "offline",
        hideErrors: true,
        checkTimeoutInterval: 60_000,
      });
      childBot.loadPlugin(pathfinder);
      childBot.loadPlugin(collectBlockPlugin);

      const entry = {
        bot: childBot,
        spec,
        busy: false,
        job: null,
        followTarget: followTarget || this.fatherName,
        timer: null,
      };

      const timeout = setTimeout(() => {
        try { childBot.quit(); } catch { /* ignore */ }
        this.children.delete(spec.name);
        done({ ok: false, name: spec.name, reason: "spawn_timeout" });
      }, 15_000);

      childBot.once("spawn", async () => {
        const m = new Movements(childBot);
        m.allowSprinting = true;
        m.canDig = false; // NEVER dig through kids' buildings!
        m.canOpenDoors = true;
        childBot.pathfinder.setMovements(m);

        this.children.set(spec.name, entry);
        this.onEvent({ type: "child_spawn", name: spec.name, role: spec.role });

        // Give starter kit via cheats if allowed, then auto-equip armor!
        if (this.cheats && spec.starterItems?.length) {
          for (const [item, cnt] of spec.starterItems) {
            await cheatGive(childBot, item, cnt);
          }
          await equipArmor(childBot, () => {}, { silent: true });
        }

        // Gentle follow + self-defense heartbeat
        entry.timer = setInterval(() => {
          if (!childBot.entity || entry.busy) return;
          // Auto-defend if a non-creeper mob is right next to the child bot
          for (const ent of Object.values(childBot.entities || {})) {
            if (!HOSTILES.has(ent.name) || ent.name === "creeper") continue;
            if (childBot.entity.position.distanceTo(ent.position) < 4.5) {
              this.runOnChild(entry, "fight", (sig) => fightNear(childBot, () => {}, HOSTILES, sig));
              return;
            }
          }
          const target = childBot.players[entry.followTarget]?.entity || childBot.players[this.fatherName]?.entity;
          if (target && childBot.entity.position.distanceTo(target.position) > 4.5) {
            try {
              childBot.pathfinder.setGoal(new goals.GoalFollow(target, 3), true);
            } catch { /* ignore */ }
          }
        }, 2000);

        done({ ok: true, name: spec.name, role: spec.role, label: spec.label });
      });

      childBot.once("kicked", (reason) => {
        this.cleanupChild(spec.name);
        done({ ok: false, name: spec.name, reason: "kicked: " + String(reason).slice(0, 120) });
      });

      childBot.once("error", (err) => {
        this.cleanupChild(spec.name);
        done({ ok: false, name: spec.name, reason: String(err.message || err) });
      });

      childBot.once("end", () => {
        this.cleanupChild(spec.name);
      });
    });
  }

  /**
   * Spawns `count` child bots sequentially with a small stagger so the LAN server isn't hit all at once.
   */
  async spawnTeam(count = 1, roleHint = null, followTarget = null) {
    const targetCount = Math.max(1, Math.min(count, this.maxChildren));
    const results = [];
    for (let i = 0; i < targetCount; i++) {
      const r = await this.spawnChild(i === 0 ? roleHint : null, followTarget);
      results.push(r);
      if (!r.ok) break;
      if (i + 1 < targetCount) await sleep(600);
    }
    return results;
  }

  cleanupChild(name) {
    const entry = this.children.get(name);
    if (!entry) return;
    if (entry.timer) clearInterval(entry.timer);
    this.children.delete(name);
  }

  dismissAll() {
    const names = this.activeNames();
    for (const name of names) {
      const entry = this.children.get(name);
      if (entry?.timer) clearInterval(entry.timer);
      try { entry?.bot?.quit?.(); } catch { /* ignore */ }
      this.children.delete(name);
    }
    this.onEvent({ type: "children_dismissed", count: names.length, names });
    return names;
  }

  runOnChild(entry, jobName, fn) {
    if (!entry?.bot?.entity) return false;
    entry.job = jobName;
    entry.busy = true;
    try { entry.bot.pathfinder.setGoal(null); } catch { /* ignore */ }
    const signal = () => entry.job === jobName && this.children.has(entry.spec.name);
    Promise.resolve()
      .then(() => fn(signal))
      .catch(() => {})
      .finally(() => {
        if (entry.job === jobName) {
          entry.job = null;
          entry.busy = false;
        }
      });
    return true;
  }

  /**
   * Dispatches a command from Bot Father to all active child bots (or a role-matched subset).
   */
  dispatchOrder(order, username, arg = null) {
    const entries = [...this.children.values()];
    if (!entries.length) return { dispatched: 0, names: [] };

    const silentSay = () => {};
    const dispatched = [];

    for (const entry of entries) {
      const b = entry.bot;
      if (!b?.entity) continue;

      if (order === "stop") {
        entry.job = null;
        entry.busy = false;
        try { b.pathfinder.setGoal(null); b.clearControlStates(); } catch { /* ignore */ }
        dispatched.push(entry.spec.name);
        continue;
      }

      if (order === "follow") {
        entry.job = null;
        entry.busy = false;
        entry.followTarget = arg || username || this.fatherName;
        const p = b.players[entry.followTarget]?.entity;
        if (p) {
          try { b.pathfinder.setGoal(new goals.GoalFollow(p, 3), true); } catch { /* ignore */ }
        }
        dispatched.push(entry.spec.name);
        continue;
      }

      const taskMap = {
        wood: (sig) => chopWood(b, silentSay, sig),
        mine: (sig) => mineStone(b, silentSay, sig, arg || "any"),
        dig: (sig) => digDown(b, silentSay, sig, { mode: arg === "deep" ? "deep" : "normal", allowCheat: this.cheats }),
        stollen: (sig) => branchMineExpedition(b, silentSay, sig, arg || "eisen", null, { allowCheat: this.cheats }),
        bridge: (sig) => buildBridge(b, silentSay, sig, placeAt, { allowCheat: this.cheats }),
        minecart: (sig) => buildMinecartLine(b, silentSay, sig, placeAt, { allowCheat: this.cheats }),
        house: (sig) => buildHut(b, silentSay, sig, null, { allowCheat: this.cheats }),
        fight: (sig) => fightNear(b, silentSay, HOSTILES, sig),
        equip_armor: () => equipArmor(b, silentSay, { allowCheat: this.cheats }),
        tnt: (sig) => useTNT(b, silentSay, sig, { allowCheat: this.cheats }),
        door: () => useDoor(b, silentSay, arg || "open"),
        give: () => giveItem(b, silentSay, username, arg || "loot", true),
        pickup: (sig) => pickupItems(b, silentSay, sig),
        chest: () => stashChest(b, silentSay, null),
        craft: () => craftSmart(b, silentSay, arg || "schwert", { allowCheat: this.cheats }),
      };

      if (taskMap[order]) {
        this.runOnChild(entry, order, taskMap[order]);
        dispatched.push(entry.spec.name);
      }
    }

    this.onEvent({ type: "botfather_order", order, arg, by: username, bots: dispatched });
    return { dispatched: dispatched.length, names: dispatched };
  }

  statusText() {
    if (!this.children.size) return "Ich bin gerade allein — sag '!kb rufen' oder 'wir brauchen mehr Hilfe'!";
    const list = [...this.children.values()]
      .map((e) => `${e.spec.name} (${e.job || e.spec.label})`)
      .join(", ");
    return `Aktive Kinderbots (${this.children.size}): ${list}`;
  }

  helpText() {
    return "Kinderbot-Befehle: !kb rufen [anzahl|name], !kb liste, !kb status, !kb holz, !kb mine, !kb stollen, !kb bauen, !kb brücke, !kb lore, !kb kampf, !kb folge, !kb bleib, !kb tnt, !kb weg";
  }

  introduceTeam() {
    return CHILD_ROLES.map((r) => `${r.name} (${r.label}): ${r.hobby}.`);
  }
}
