import { isDeepStrictEqual } from 'node:util';
import { normalizeKidText } from './chat.mjs';
import pf from 'mineflayer-pathfinder';
import {intentOf, chopWood, mineStone, giveItem, stashChest, eatNow, showInventory, pickupItems, useDoor, smeltItems, sleepNow, placeTorches, placeAt} from './tasks.mjs';
import {craftAnyItem, equipArmor, goHome, searchResource, remember} from './life.mjs';
import {buildArchitecturePhase, repairHouse} from './architecture.mjs';

// null = not a compound; invalid compounds must never fall back to first-keyword matching.
const maxSteps = 8;
function makeSteps(parts) {
  let previous;
  return parts.map(raw => {
    const step = {raw, ...intentOf(raw)};
    if (step.action === 'give' && step.arg === 'loot' && /\b(es|das|sie|ihn|ihm|davon)\b/.test(raw)) {
      const craftQueries = {spitzhacke:'pickaxe',schwert:'sword',axt:'axe',schaufel:'shovel',fackeln:'torch'};
      const query = previous?.action === 'wood' ? 'wood' : previous?.action === 'mine' && ['stone','iron','diamond','coal','copper'].includes(previous.arg) ? previous.arg : previous?.action === 'craft_item' ? craftQueries[previous.arg] : null;
      if (!query) return {raw}; // ambiguous delivery must never default to arbitrary loot
      step.arg = query;
    }
    if (step.action === 'give' && step.arg === 'loot' && !/\b(alles|loot|beute|sachen|zeug)\b/.test(raw)) return {raw};
    const numbers = raw.match(/[-+]?\d+(?:[.,]\d+)?/g);
    if (numbers && (numbers.length !== 1 || !step.count || String(step.count) !== numbers[0])) return {raw};
    if (step.action !== 'ack_negation') previous = step;
    return step;
  });
}
export function extractInstructionPlan(message) {
  const text = normalizeKidText(message).replace(/^(?:(?:hey|bitte|mino(?:botto)?)\b[\s,:!]+)+/,'');
  const parts = text.split(/\s*(?:[,;]\s*)?(?:\bund\s+)?\b(?:dan[n]?|danach|anschließend|anschliessend)\b\s*|\s*[,;]\s*|\s+und\s+/u);
  if (parts.length < 2) return null;
  if (/^(?:wie|wer|warum|woher|wo|was ist|was sind)\b/.test(text)) return null;
  if (/\b(?:wenn|falls|ohne|sagte?|meinte|behauptet|entweder|oder)\b|[„“”"«»]/.test(text)) return {kind:'invalid'};
  const command = /^(?:(?:bitte|erst|zuerst|jetzt|aber|nicht|jeah)\s+)*(?:kannst du|hol\w*|hack\w*|bau\w*|grab\w*|gib|bring\w*|leg\w*|pack\w*|in die|craft\w*|mach\w*|zeig\w*|zeigen|zieh\w*|nimm|heb\w*|samm\w*|iss|schlaf\w*|geh\w*|komm\w*|such\w*|find\w*|bleib|stopp?|lass|schmelz\w*|zünd\w*|spreng\w*|setz\w*|folge|benutzen|steig\w*|werf\w*|reparieren|ernte|pflanz\w*|öffne|benutze|lauf\w*)\b/u;
  const direct = p => command.test(p) || /^(?:(?:kein\w*|nicht)\s+)?(?:holz|baum|stein|kohle|kupfer|eisen)\s+(?:abbauen|hacken)\b/.test(p);
  if (!parts.some(direct)) return null;
  if (!parts.every(direct) || (/\b(?:kein\w*|nicht)\b/.test(parts[0]) && !command.test(parts[1]))) return {kind:'invalid'};
  if (parts.length > maxSteps || parts.some(p => !p) || text.length > 256) return {kind:'invalid'};
  const steps = makeSteps(parts);
  const control = ['stop', 'stay', 'own_work'].find(action=>steps.some(s=>s.action===action));
  if (control) return {kind:'control',action:control};
  if (steps.some(s => !s.action)) return {kind:'invalid'};
  return { kind: 'plan', steps };
}

const successChecks = {
  house:r=>r.placed>0, repair_house:r=>r.intact || r.repaired>0,
  wood:(r,s)=>r.gained >= (s.count || 1), mine:(r,s)=>(s.arg==='stone'?r.gainedStone:r.gainedOre) >= (s.count || 1),
  eat:r=>r.ate, craft_item:r=>r.made?.length, give:r=>r.given>0, food:r=>r.given>0,
  sleep:r=>r.slept, inventory:r=>typeof r.summary==='string', chest:r=>r.stored>0,
  pickup:r=>r.picked?.length, gohome:r=>r.went, equip_armor:r=>r.equipped?.length || r.alreadyWorn?.length,
  door:r=>r.used, smelt:r=>r.smelted, light:r=>r.placed>0, search_point:r=>r.found,
};
export async function executeInstructionPlan(plan, handlers, signal = () => true) {
  const results = [];
  if (plan?.kind !== 'plan' || !Array.isArray(plan.steps) || plan.steps.length < 2 || plan.steps.length > maxSteps ||
      !plan.steps.every(s => typeof s?.raw === 'string' && s.raw.length <= 256)) return {status:'invalid', results};
  const steps = makeSteps(plan.steps.map(s => s.raw));
  if (!isDeepStrictEqual(steps, plan.steps) || !steps.every(s => s.action === 'ack_negation' || (s.action && handlers && Object.hasOwn(handlers,s.action) && typeof handlers[s.action] === 'function'))) return {status:'invalid', results};
  for (const step of steps) {
    if (!signal()) return { status: 'cancelled', results };
    if (step.action === 'ack_negation') continue;
    let result;
    try { result = await handlers[step.action](step, signal); }
    catch (err) { return {status:signal() ? 'failed' : 'cancelled', action:step.action, error:String(err?.message || err),results}; }
    if (!signal()) return { status:'cancelled', results };
    if (!result || result.error || result.ok === false || (Object.hasOwn(successChecks, step.action) && !successChecks[step.action](result,step)))
      return {status:'failed', action:step.action, result, results};
    results.push({ action: step.action, result });
  }
  return { status: 'done', results };
}
// Only finite body operations are allowed here; do not call doIntent recursively or start nested jobs.
export function makePlanHandlers({ bot, say, username, memory = {}, allowCheat = false }) {
  const opts = {allowCheat};
  return {
    inventory: () => showInventory(bot,say),
    eat: s => eatNow(bot,say,{...opts,preferred:s.arg}),
    follow: async () => {
      const p=bot.players[username]?.entity?.position;
      if (!p) return {ok:false,reason:'player_not_visible'};
      await bot.pathfinder.goto(new pf.goals.GoalNear(p.x,p.y,p.z,2));
      const current=bot.players[username]?.entity?.position;
      return {ok:!!current && bot.entity.position.distanceTo(current)<4};
    },
    wood: (_,live) => chopWood(bot,say,live),
    mine: (s,live) => mineStone(bot,say,live,s.arg,{...opts,count:s.count}),
    pickup: (_,live) => pickupItems(bot,say,live),
    give: s => giveItem(bot,say,username,s.arg,s.all),
    food: () => giveItem(bot,say,username,'food',false),
    craft_item: s => craftAnyItem(bot,say,s.arg,opts),
    equip_armor: s => equipArmor(bot,say,{...opts,wantSlot:s.arg}),
    door: s => useDoor(bot,say,s.arg), smelt: () => smeltItems(bot,say),
    sleep: () => sleepNow(bot,say,memory), light: () => placeTorches(bot,say),
    chest: async () => { const r=await stashChest(bot,say,memory); if(r.at) remember(memory,'chest',r.at); return r; },
    gohome: () => goHome(bot,say,memory),
    search_point: (s,live) => searchResource(bot,say,live,s.arg,memory),
    house: (s,live) => buildArchitecturePhase(bot,say,live,memory,placeAt,{...opts,...s.arg}),
    repair_house: (_,live) => repairHouse(bot,say,live,memory,placeAt,opts),
  };
}
