import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Vec3 } from 'vec3';
import registryFor from 'prismarine-registry';
import blockFor from 'prismarine-block';
import physics from 'prismarine-physics';
import pf from 'mineflayer-pathfinder';

import * as nav from './navigation.mjs';
const registry = registryFor('1.21.11');
const Block = blockFor(registry);
const emptyControls = () => ({forward:false, back:false, left:false, right:false, jump:false, sprint:false, sneak:false});
function hallway(name = 'oak_door', initiallyOpen = false) {
  const bot = new EventEmitter();
  let open = initiallyOpen;
  const clicks = [];
  Object.assign(bot, { version: '1.21.11', registry, entities: {}, controlState: emptyControls(), jumpTicks: 0,
    inventory: { items: () => [{ type: registry.itemsByName.dirt.id, count: 64 }], slots: [] },
    entity: { position: new Vec3(.5, 64, .5), velocity: new Vec3(0,0,0), yaw: 0, pitch: 0, effects: {}, attributes: {}, onGround: true },
    clearControlStates() { this.controlState = emptyControls(); }, setControlState(k,v) { this.controlState[k]=v; },
    look(yaw,pitch) { Object.assign(this.entity,{yaw,pitch}); },
    blockAt(v) {
      const pos = v.floored(); const {x,y,z} = pos;
      if (x < -1 || x > 5 || z < -1 || z > 1 || y < 63 || y > 66) return null;
      const isDoor = x === 2 && z === 0 && (y === 64 || y === 65);
      const solid = y === 63 || y === 66 || Math.abs(z) === 1 || x === -1 || x === 5;
      const b = isDoor ? Block.fromProperties(name, { open, facing: 'east', half: y === 64 ? 'lower':'upper' }, 0)
        : Block.fromStateId(registry.blocksByName[solid ? 'stone':'air'].defaultState, 0);
      b.position = pos; return b;
    },
    async activateBlock(b) { clicks.push(b.position.toString()); open = !open; }
  });
  const world = { getBlock: pos => bot.blockAt(pos) };
  bot.physics = physics.Physics(registry, world);
  pf.pathfinder(bot);
  const m = new nav.SafeMovements(bot); m.canDig = false; m.canOpenDoors = true;
  bot.pathfinder.setMovements(m);
  async function walk() {
    const goal = new pf.goals.GoalBlock(4,64,0);
    bot.pathfinder.setGoal(goal);
    for (let i=0; i<120 && bot.pathfinder.goal; i++) {
      bot.emit('physicsTick'); await Promise.resolve();
      bot.physics.simulatePlayer(new physics.PlayerState(bot,bot.controlState),world).apply(bot);
    }
    return goal.isEnd(bot.entity.position.floored());
  }
  return {bot, clicks, walk};
}

test('closed two-block wooden door: real planner and physics reach the other side without digging or scaffolding', async () => {
  const h = hallway(); assert.equal(await h.walk(), true); assert.deepEqual(h.clicks, ['(2, 64, 0)']);
});

test('a jammed door gets at most two replans before goto rejects, never toggling open doors or clearing a replacement goal', async () => {
  const h = hallway(); const {bot} = h;
  bot.activateBlock = async b => { h.clicks.push(b.name); }; // ignored interaction (server protection)
  const goal = new pf.goals.GoalBlock(4,64,0);
  const pending = bot.pathfinder.goto(goal);
  pending.catch(() => {});
  for (let i=0; i<5 && bot.pathfinder.goal; i++) {
    bot.emit('physicsTick');
    // Same reset the real executor emits after 3500ms without reaching its waypoint.
    bot.emit('path_reset','stuck'); await Promise.resolve();
  }
  assert.equal(bot.pathfinder.goal,null);
  await assert.rejects(pending);
  assert.ok(h.clicks.length <= 3);
});

test('an empty noPath is not a successful goto on the installed pathfinder', async () => {
  const {bot, clicks} = hallway('iron_door');
  bot.entity.position.x = 1.5;
  const pending = bot.pathfinder.goto(new pf.goals.GoalBlock(4,64,0));
  bot.emit('physicsTick');
  await assert.rejects(pending); assert.deepEqual(clicks,[]);
});
