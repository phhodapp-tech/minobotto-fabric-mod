import { Vec3 } from 'vec3';

// Inventory decisions use the current backpack, never remembered or expected yields.
function plain(item) {
  return !item.nbt && !item.components?.length && !item.componentMap?.size && !item.removedComponents?.length;
}

export function fitsPlainGrant(bot, name, amount) {
  const inv = bot.inventory;
  if (!inv?.items) return false;
  const size = bot.registry?.itemsByName?.[name]?.stackSize ?? 64;
  const free = inv.emptySlotCount?.() ?? Math.max(0, 36 - inv.items().length);
  return free * size + inv.items().filter(i => i.name === name && plain(i))
    .reduce((n,i) => n + Math.max(0,(i.stackSize ?? size) - i.count),0) >= amount;
}

// Only common bulk materials may leave automatically. Keep a working supply of each;
// food, gear, ores, unusual components and unknown items stay in the backpack.
const reserve = name => {
  if (name.endsWith('_log') || name.endsWith('_stem')) return 8;
  if (name.endsWith('_planks')) return 16;
  if (['cobblestone','cobbled_deepslate','dirt'].includes(name)) return 32;
  if (['gravel','granite','diorite','andesite','sand','wheat_seeds'].includes(name)) return 8;
  return Infinity;
};
const total = (items,name) => items.filter(i => i.name === name).reduce((s,i) => s+i.count,0);

export async function stowExcess(bot, memory, {signal = () => true} = {}) {
  const pos = memory?.chest;
  if (!pos || ![pos.x,pos.y,pos.z].every(Number.isSafeInteger) || !signal() || bot.currentWindow ||
      (bot.inventory?.emptySlotCount?.() ?? 36) > 3) return {stored:0};
  const target = new Vec3(pos.x,pos.y,pos.z);
  if (!(bot.entity?.position?.distanceTo(target.offset(0.5,0.5,0.5)) <= 4)) return {stored:0};
  const block = bot.blockAt(target);
  if (!['chest','barrel'].includes(block?.name)) return {stored:0};
  let win, stored = 0;
  try {
    win = await bot.openContainer(block);
    // While the window is open its player slots, not bot.inventory, are authoritative.
    const bag = () => win.items();
    let attempts = 0;
    for (const name of new Set(bag().map(i => i.name))) {
      if (!signal() || attempts >= 3) break;
      const same = bag().filter(i => i.name === name);
      const amount = Math.min(64,total(same,name) - reserve(name));
      // Mineflayer selects source by type: never let it pick a custom stack of this type.
      if (amount <= 0 || !same.every(plain)) continue;
      attempts++;
      const carried = total(same,name), inChest = total(win.containerItems(),name);
      try { await win.deposit(same[0].type,null,amount); } catch { /* partial transfers can still land */ }
      stored += Math.max(0, Math.min(amount, carried-total(bag(),name),total(win.containerItems(),name)-inChest));
    }
  } catch { /* stale chest, cancelled interaction or full container */ }
  finally { if (win) await win.close(); }
  return {stored};
}
