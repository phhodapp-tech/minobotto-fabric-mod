/**
 * MinoBotto BERSERKER MODE:
 * - Equips maximum war gear (Netherite/Diamond armor, sword, bow+arrows, shield, golden apples, strength/speed buffs)
 * - VISIBLE FROM OUTSIDE: dark-red glowing outline + [BERSERKER] red nameplate + glowing red eye particles + angry sparks!
 * - Damage-first monster hunting (ignores normal fear/retreat; only eats golden apple at <= 6 HP)
 * - 2-Strike Player Retaliation Rule:
 *     Hit #1 -> Warns player with armed threat ("Noch EIN Schlag und ich setze meine Waffe ein!")
 *     Hit #2 -> Aggressively fights back against that player!
 * - Automatically decays on command OR after 5 minutes of peace (no monsters & no attacks).
 */
import pathfinderPkg from "mineflayer-pathfinder";
import { germanName } from "./chat.mjs";
import { cheatGive, equipArmor, SWORD_ORDER } from "./life.mjs";

const { goals } = pathfinderPkg;

const DECAY_MS = 5 * 60 * 1000; // 5 minutes peaceful decay

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function countInv(bot, name) {
  return (bot.inventory?.items?.() || []).filter((i) => i.name === name).reduce((s, i) => s + i.count, 0);
}

export class BerserkerController {
  constructor(bot, say, hostiles, opts = {}) {
    this.bot = bot;
    this.say = say;
    this.hostiles = hostiles;
    this.allowCheat = opts.allowCheat !== false;
    this.onEvent = opts.onEvent || (() => {});

    this.active = false;
    this.activatedAt = 0;
    this.lastActionAt = 0;
    this.lastStrike = new Map();
    this.playerStrikes = new Map(); // username -> strike count
    this.hostilePlayers = new Set(); // players who crossed 2 strikes!
    this.auraTimer = null;
    this.retryAfter = new WeakMap();
  }

  isActive() {
    return this.active;
  }

  /**
   * Turns ON Berserker Mode: full war gear + visible glowing red aura & red eye particles!
   */
  async activate(byUser = null) {
    if (this.active) return { active: true };
    const generation = this.generation = Symbol();
    const current = () => this.active && this.generation === generation;
    this.retryAfter = new WeakMap();
    this.active = true;
    this.lastStrike.clear();
    this.activatedAt = Date.now();
    this.lastActionAt = Date.now();
    this.playerStrikes.clear();
    this.hostilePlayers.clear();

    this.say("BERSERKER-MODUS AKTIV! ROTE AUGEN AN — ICH MACHE ALLES PLATT!", true);
    this.onEvent({ type: "berserker", state: "on", by: byUser });

    // 1. Arm to the teeth!
    if (this.allowCheat) {
      const warKit = [
        ["netherite_helmet", 1],
        ["netherite_chestplate", 1],
        ["netherite_leggings", 1],
        ["netherite_boots", 1],
        ["netherite_sword", 1],
        ["shield", 1],
        ["bow", 1],
        ["arrow", 32],
        ["golden_apple", 8],
      ];
      for (const [item, cnt] of warKit) {
        if (!current()) return { active: false };
        if (countInv(this.bot, item) < 1) {
          await cheatGive(this.bot, item, cnt);
        }
      }
    }
    if (!current()) return { active: false };
    await equipArmor(this.bot, () => {}, { silent: true });
    if (!current()) return { active: false };
    const sword = this.bot.inventory.items().find((i) => SWORD_ORDER.includes(i.name));
    if (sword) { try { await this.bot.equip(sword, "hand"); } catch { /* ignore */ } }

    if (!current()) return { active: false };

    // 2. Make Berserker Mode UNMISTAKABLY VISIBLE from outside (red glow + [BERSERKER] red tag + buffs + red eye sparks!)
    if (this.allowCheat && typeof this.bot.chat === "function") {
      try {
        this.bot.chat("/team add mino_berserk");
        this.bot.chat("/team modify mino_berserk color dark_red");
        this.bot.chat('/team modify mino_berserk prefix {"text":"[BERSERKER] ","color":"dark_red","bold":true}');
        this.bot.chat(`/team join mino_berserk ${this.bot.username}`);
        this.bot.chat(`/effect give ${this.bot.username} minecraft:glowing 300 0 true`);
        this.bot.chat(`/effect give ${this.bot.username} minecraft:strength 300 1 false`);
        this.bot.chat(`/effect give ${this.bot.username} minecraft:speed 300 0 false`);
      } catch { /* ignore */ }
    }

    // 3. Periodic red eye-spark & angry particle aura!
    if (this.auraTimer) clearInterval(this.auraTimer);
    this.auraTimer = setInterval(() => this.emitRedEyeAura(), 1400);
    this.emitRedEyeAura();

    return { active: true };
  }

  emitRedEyeAura() {
    if (!this.active) return;
    if (Date.now() - this.activatedAt >= 10 * 60_000) {
      this.deactivate("time_limit");
      return;
    }
    // Check 5-minute peaceful decay!
    if (Date.now() - this.lastActionAt >= DECAY_MS) {
      this.deactivate("peaceful_decay");
      return;
    }
    if (!this.bot.entity || !this.allowCheat || typeof this.bot.chat !== "function") return;
    const p = this.bot.entity.position;
    const x = p.x.toFixed(2);
    const eyeY = (p.y + 1.62).toFixed(2);
    const z = p.z.toFixed(2);
    try {
      // Glowing red dust sparks right around his eyes + angry villager sparks overhead!
      this.bot.chat(`/particle minecraft:dust{color:[1.0,0.0,0.0],scale:1.5} ${x} ${eyeY} ${z} 0.18 0.08 0.18 0 6`);
      this.bot.chat(`/particle minecraft:angry_villager ${x} ${(p.y + 1.9).toFixed(2)} ${z} 0.25 0.15 0.25 0 2`);
    } catch { /* ignore */ }
  }

  /**
   * Turns OFF Berserker Mode and clears all red glowing effects!
   */
  deactivate(reason = "command") {
    if (!this.active) return { active: false };
    this.active = false;
    this.playerStrikes.clear();
    this.hostilePlayers.clear();
    if (this.auraTimer) {
      clearInterval(this.auraTimer);
      this.auraTimer = null;
    }
    if (this.allowCheat && typeof this.bot.chat === "function") {
      try {
        this.bot.chat(`/team leave ${this.bot.username}`);
        this.bot.chat(`/effect clear ${this.bot.username} minecraft:glowing`);
        this.bot.chat(`/effect clear ${this.bot.username} minecraft:strength`);
        this.bot.chat(`/effect clear ${this.bot.username} minecraft:speed`);
      } catch { /* ignore */ }
    }
    this.say(
      reason === "peaceful_decay"
        ? "Puh, 5 Minuten Ruhe — mein Berserker-Modus klingt ab. Bin wieder euer friedlicher MinoBotto!"
        : "Berserker-Modus aus! Tief durchatmen — ich bin wieder ganz lieb!",
      true
    );
    this.onEvent({ type: "berserker", state: "off", reason });
    return { active: false, reason };
  }

  /**
   * 2-Strike Player Retaliation Rule when hit in Berserker Mode:
   * - Strike 1: Fierce armed warning!
   * - Strike 2+: Marks player as combat target and retaliates!
   */
  onHitByPlayer(attackerName) {
    if (!this.active || !attackerName || attackerName === this.bot.username) return null;
    this.lastActionAt = Date.now();
    this.expireStrikes();
    this.lastStrike.set(attackerName, Date.now());
    if (this.hostilePlayers.has(attackerName)) return { action: "defend", strikes: 2 };
    const strikes = (this.playerStrikes.get(attackerName) || 0) + 1;
    this.playerStrikes.set(attackerName, strikes);

    if (strikes === 1) {
      this.say(`WARNUNG ${attackerName}! Fass mich NICHT nochmal an — sonst setze ich mein Schwert gegen dich ein!`, true);
      this.onEvent({ type: "berserker_warn", player: attackerName, strikes });
      return { action: "warn", strikes };
    }
    this.hostilePlayers.add(attackerName);
    this.say(`DU HAST ES SO GEWOLLT, ${attackerName}! ZWEITER SCHLAG — JETZT GREIF ICH AN!`, true);
    this.onEvent({ type: "berserker_retaliate", player: attackerName, strikes });
    return { action: "retaliate", strikes };
  }

  /**
   * Finds the highest-priority Berserker target within 28 blocks:
   * 1) Retaliated player (2+ strikes) within 18 blocks
   * 2) Any hostile mob within 28 blocks
   */
  expireStrikes() {
    for (const [name, at] of this.lastStrike) {
      if (Date.now() - at < 30_000) continue;
      this.lastStrike.delete(name);
      this.playerStrikes.delete(name);
      this.hostilePlayers.delete(name);
    }
  }

  findBerserkTarget() {
    this.expireStrikes();
    if (!this.bot.entity) return null;
    const pos = this.bot.entity.position;

    for (const pName of this.hostilePlayers) {
      const ent = this.bot.players?.[pName]?.entity;
      if (ent && ent.isValid && !(this.retryAfter.get(ent) > Date.now()) && pos.distanceTo(ent.position) <= 18) {
        return { ent, name: pName, isPlayer: true, d: pos.distanceTo(ent.position) };
      }
    }

    let best = null;
    let bestD = 28;
    for (const ent of Object.values(this.bot.entities || {})) {
      if (ent.isValid === false || this.retryAfter.get(ent) > Date.now() || !this.hostiles.has(ent.name) || !ent.position) continue;
      const d = pos.distanceTo(ent.position);
      if (d < bestD) { bestD = d; best = { ent, name: germanName(ent.name), isPlayer: false, d }; }
    }
    return best;
  }

  /**
   * Relentless damage-first Berserker attack loop!
   * Prioritizes dealing maximum damage over self-preservation (only eats a golden apple if HP <= 6).
   */
  async huntTick(signal) {
    if (!this.active || !this.bot.entity) return { hits: 0 };
    const found = this.findBerserkTarget();
    if (!found) return { hits: 0, idle: true };

    const target = found.ent;
    let pursuing = false;
    const sword = this.bot.inventory.items().find((i) => SWORD_ORDER.includes(i.name));
    if (sword) { try { await this.bot.equip(sword, "hand"); } catch { /* ignore */ } }

    let hits = 0;
    const deadline = Date.now() + 10_000;
    while (this.active && Date.now() < deadline && signal()) {
      if (!target.isValid) break;
      const dist = this.bot.entity.position.distanceTo(target.position);
      if (dist > 28) break;

      // Only quick-chomp a golden apple at critical HP (<= 6), never flee!
      if ((this.bot.health ?? 20) <= 6) {
        const gapple = this.bot.inventory.items().find((i) => i.name === "golden_apple" || i.name === "enchanted_golden_apple");
        if (gapple) {
          try {
            await this.bot.equip(gapple, "hand");
            await this.bot.consume();
            if (sword) await this.bot.equip(sword, "hand");
          } catch { /* keep swinging! */ }
        }
      }

      if (dist > 3.1) {
        try {
          if (typeof this.bot.setControlState === "function") this.bot.setControlState("sprint", true);
          if (!pursuing) {
            this.bot.pathfinder.setGoal(new goals.GoalFollow(target, 2), true);
            pursuing = true;
          }
        } catch { /* ignore */ }
        await sleep(180);
        continue;
      }

      if (pursuing) this.bot.pathfinder.setGoal(null);
      pursuing = false;
      if (typeof this.bot.lookAt === "function") {
        try { await this.bot.lookAt(target.position.offset(0, 1.1, 0), true); } catch { /* ignore */ }
      }
      try {
        this.bot.attack(target);
        hits++;
        this.lastActionAt = Date.now();
      } catch { /* ignore */ }
      await sleep(520);
    }

    if (this.active && signal()) {
      if (pursuing) this.bot.pathfinder.setGoal(null);
      this.bot.setControlState?.("sprint", false);
      if (!hits && target.isValid) this.retryAfter.set(target, Date.now() + 30_000);
    }
    if (!target.isValid && hits > 0) {
      this.say(`ERLEDIGT! ${found.name} ist Geschichte — WER WILL ALS NÄCHSTES?!`, true);
      if (found.isPlayer) this.hostilePlayers.delete(found.name);
    }
    return { hits, target: found.name };
  }
}
