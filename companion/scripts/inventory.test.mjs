import test from 'node:test';
import assert from 'node:assert/strict';
import * as life from './life.mjs';

function pack(items = []) {
  const commands = [];
  return { username: 'MinoBotto', commands, inventory: {items: () => items.filter(i => i.count > 0), emptySlotCount: () => 3},
    chat(command) { commands.push(command); }, findBlock: () => null, recipesFor: () => [], registry: { itemsByName: {} } };
}
const item = (name, count, type=1) => ({name,count,type});

test('a claimed partial /give is not a full delivery; malformed or oversized grants do nothing', async () => {
  const bread = item('bread', 2); const bot = pack([bread]);
  bot.chat = s => {bot.commands.push(s); bread.count++};
  assert.equal(await life.cheatGive(bot, 'bread', 4), false);
  for (const [name,n] of [['bread',65],['bread',0],['bread',0.5],['bread apple',1]]) assert.equal(await life.cheatGive(bot,name,n),false);
  assert.equal(bot.commands.length,1);
});

test('a packed bag is never emptied onto the ground for /give; merge space still works', async () => {
  const blocks = item('cobblestone',16), torch = item('torch',62,2); const bot = pack([blocks,torch]);
  bot.inventory.emptySlotCount = () => 0;
  bot.toss = () => {blocks.count=0}; bot.chat = s => {bot.commands.push(s); torch.count+=2};
  assert.equal(await life.cheatGive(bot,'bread',4),false);
  assert.equal(blocks.count,16); assert.deepEqual(bot.commands,[]);
  assert.equal(await life.cheatGive(bot,'torch',2),true);
});

test('stows only excess at the remembered reachable chest and confirms both sides of each transfer', async () => {
  const bag = [item('cobblestone',32,1),item('cobblestone',16,1),item('diamond',64,2),item('bread',2,3),item('oak_log',16,4),{...item('oak_log',1,4),components:[{type:'custom_name'}]}];
  const bot=pack(bag); const chest={name:'chest'}; let closed=0,opens=0,moved=0;
  bot.inventory.emptySlotCount=()=>1; bot.entity={position:{distanceTo:()=>2}}; bot.blockAt=()=>chest;
  const window={items:()=>bag.filter(i=>i.count), containerItems:()=>[item('cobblestone',moved)],
    deposit:async(type,meta,n)=>{assert.equal(type,1);const actual=Math.min(5,n);bag[0].count-=actual;moved+=actual}, close:()=>closed++};
  bot.openContainer=async()=>{opens++;return window};
  assert.equal(typeof life.stowExcess,'function');
  assert.equal((await life.stowExcess(bot,{})).stored,0); assert.equal(opens,0);
  const memory={chest:{x:1,y:64,z:2}};
  assert.equal((await life.stowExcess(bot,memory)).stored,5); assert.equal(closed,1);
  assert.equal(bag[4].count,16); assert.equal(bag[2].count,64);
  window.deposit=async()=>{}; assert.equal((await life.stowExcess(bot,memory)).stored,0); assert.equal(closed,2);
});

const tools=['stone_pickaxe','stone_axe','stone_shovel','stone_sword'].map((n,i)=>item(n,1,i+5));
test('safe meal equivalents count together; a single torch or snack is not a reserve', () => {
  const bot=pack([...tools,item('torch',1),item('sweet_berries',2),item('cooked_salmon',2)]);
  assert.deepEqual(life.missingBasicKit(bot),['fackeln']);
  assert.deepEqual(life.missingBasicKit(pack([...tools,item('torch',8),item('bread',1)])),['brot']);
});

test('idle upkeep crafts from the backpack first, grants only the deficit, and backs off after denial', async () => {
  const bread=item('bread',3), torch=item('torch',7); const bot=pack([...tools,bread,torch]);
  bot.registry.itemsByName.torch={id:1};bot.recipesFor=()=>[{result:{count:4}}]; bot.craft=async()=>{torch.count+=4};
  assert.equal(typeof life.maintainInventory,'function');
  const opts={allowCheat:true};
  await life.maintainInventory(bot,{},opts); assert.deepEqual(bot.commands,[]); assert.ok(torch.count>=8);
  const denied=await life.maintainInventory(bot,{},opts); assert.deepEqual(bot.commands,['/give MinoBotto minecraft:bread 1']);
  assert.equal(bread.count,3); assert.equal(denied.gained,0);
  await life.maintainInventory(bot,{},opts); assert.equal(bot.commands.length,1);
});

test('craft acknowledgement without a stock change does not report a finished item', async () => {
  const bot=pack([]); bot.registry.itemsByName.observer={id:10};
  bot.recipesFor=()=>[{result:{id:10,count:1}}]; bot.craft=async()=>{};
  const made=await life.craftAnyItem(bot,()=>{},'observer',{silent:true});
  assert.deepEqual(made.made,[]);
});

test('restocks from the designated chest before using cheats; does not withdraw beyond need', async () => {
  const bread=item('bread',2,1), chestBread=item('bread',30,1);
  const bot=pack([...tools,bread,item('torch',8)]); let closed=0;
  bot.entity={position:{distanceTo:()=>2}}; bot.blockAt=()=>({name:'barrel'});
  bot.openContainer=async()=>({containerItems:()=>[chestBread],items:()=>[bread],withdraw:async(type,meta,n)=>{chestBread.count-=n;bread.count+=n},close:()=>closed++});
  const r=await life.maintainInventory(bot,{supplyChest:{x:1,y:64,z:2}},{allowCheat:true});
  assert.equal(closed,1); assert.equal(r.gained,2); assert.equal(chestBread.count,28); assert.deepEqual(bot.commands,[]);
});
