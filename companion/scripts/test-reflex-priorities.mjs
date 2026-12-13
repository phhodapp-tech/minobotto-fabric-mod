import test from 'node:test';
import assert from 'node:assert/strict';
import { Vec3 } from 'vec3';
import { BerserkerController } from './berserk.mjs';

function fixture(t) {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const mob = { id: 8, name: 'creeper', position: new Vec3(8, 0, 0), isValid: true };
  const events = [];
  const bot = { username: 'MinoBotto', entity: { position: new Vec3(0,0,0) }, entities: { 8: mob },
    inventory: {items: () => []}, pathfinder: {setGoal(){}}, players: {} };
  const ctrl = new BerserkerController(bot, () => {}, new Set(['creeper']), {allowCheat:false,onEvent:e=>events.push(e)});
  return {ctrl,bot,events};
}

test('a sighting or failed chase does not extend peaceful decay or immediately reacquire a stuck target', async t => {
  const {ctrl} = fixture(t);
  await ctrl.activate();
  try {
    const since = ctrl.lastActionAt;
    t.mock.timers.tick(1000);
    let steps=0;
    await ctrl.huntTick(() => { if (++steps===2) t.mock.timers.tick(12_000); return true; });
    assert.equal(ctrl.lastActionAt,since);
    assert.equal(ctrl.findBerserkTarget(),null);
  } finally { ctrl.deactivate(); }
});
test('a later off cannot be undone by unfinished activation', async t => {
  const {ctrl} = fixture(t);
  const pending = ctrl.activate();
  ctrl.deactivate('command');
  try { assert.equal((await pending).active,false); assert.equal(ctrl.auraTimer,null); }
  finally {clearInterval(ctrl.auraTimer);}
});
test('combat ends after a bounded session even with constant confirmed hits; warns only once per bout', async t => {
  const {ctrl,events} = fixture(t);
  await ctrl.activate();
  try {
    for (let i=0;i<100;i++) {
      t.mock.timers.tick(10_000); ctrl.onHitByPlayer('Alex');ctrl.onHitByPlayer('Alex');ctrl.onHitByPlayer('Alex'); ctrl.emitRedEyeAura();
    }
    assert.equal(ctrl.isActive(),false);
    assert.equal(events.filter(e=>e.type==='berserker_retaliate').length,1);
  } finally {ctrl.deactivate();}
});
test('an old warning or grievance cannot target a passing player later', async t => {
  const {ctrl,bot}=fixture(t); bot.entities={}; bot.players.Alex={entity:{isValid:true,position:new Vec3(1,0,0)}};
  await ctrl.activate();
  try {
    ctrl.onHitByPlayer('Alex');t.mock.timers.tick(61_000);
    assert.equal(ctrl.onHitByPlayer('Alex').action,'warn'); ctrl.onHitByPlayer('Alex');
    assert.ok(ctrl.findBerserkTarget()?.isPlayer);t.mock.timers.tick(61_000);
    assert.equal(ctrl.findBerserkTarget(),null);
  } finally {ctrl.deactivate('test');}
});
