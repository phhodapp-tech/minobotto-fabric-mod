import pf from 'mineflayer-pathfinder';
import Move from 'mineflayer-pathfinder/lib/move.js';

// 2.4.5 only supports gates, and useOne falls through to the scaffolding branch.
// Keep real collision shapes for physics. Add a cardinal, level edge only across
// the doorway, and handle its interaction separately from block placement.
const wooden = /^(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|pale_oak|bamboo|crimson|warped)_(door|fence_gate)$/;
const alongOpening = (facing, dx, dz) => ['east','west'].includes(facing) ? !!dx && !dz : !!dz && !dx;
export class SafeMovements extends pf.Movements {
  constructor(bot) {
    super(bot);
    this.canDig = false;
    this.scafoldingBlocks = []; // package spelling
    this.allow1by1towers = false;
    this.canOpenDoors = true;
    this.openable.clear();
    installNavigation(bot);
  }
  getMoveForward(node, dir, neighbors) {
    const foot = this.getBlock(node,dir.x,0,dir.z);
    if (!wooden.test(foot.name)) return super.getMoveForward(node,dir,neighbors);
    const props = foot.getProperties();
    if (!this.canOpenDoors || !alongOpening(props.facing, dir.x, dir.z)) return;
    const head = this.getBlock(node,dir.x,1,dir.z);
    if (foot.name.endsWith('_door') ? props.half !== 'lower' || head.name !== foot.name || head.getProperties().half !== 'upper' : !head.safe) return;
    const floor = this.getBlock(node,dir.x,-1,dir.z);
    if (!floor.physical || Math.abs(floor.height - node.y) > 0.01) return;
    const cost = 1 + this.exclusionStep(foot) + this.exclusionStep(head) + this.getNumEntitiesAt(foot.position,0,0,0)*this.entityCost;
    if (cost >= 100) return;
    const step = new Move(foot.position.x,node.y,foot.position.z,node.remainingBlocks,cost + 1);
    step.doorPosition = foot.position;
    neighbors.push(step);
  }
  getNeighbors(node) {
    const block = this.getBlock(node,0,0,0);
    if (!wooden.test(block.name)) return super.getNeighbors(node);
    const out = [];
    const axis = ['east','west'].includes(block.getProperties().facing) ? 'x' : 'z';
    for (const sign of [-1,1]) this.getMoveForward(node,{x:0,z:0,[axis]:sign},out);
    return out;
  }
}

const installed = new WeakSet();
export function installNavigation(bot) {
  if (installed.has(bot) || !bot.on) return;
  installed.add(bot);
  // 2.4.5 goto resolves on an empty path even for noPath/timeout. Only
  // goal_reached signals actual arrival (including the plugin's slab cases).
  const goto = bot.pathfinder.goto.bind(bot.pathfinder);
  bot.pathfinder.goto = async goal => {
    let arrived = false;
    const reached = completed => { if (completed === goal) arrived = true; };
    bot.on('goal_reached', reached);
    try {
      await goto(goal);
      if (!arrived) throw Object.assign(new Error('Navigation ended before arrival'), {name:'NoPath'});
    } finally {
      bot.removeListener('goal_reached', reached);
      if (!arrived && bot.pathfinder.goal === goal) bot.pathfinder.setGoal(null);
    }
  };
  let path = [], clicked = null, stalls = 0, generation = 0;
  function update(result) {
    path = result.path;
    // postProcessPath targets the TOP of an open door's nonempty shape.
    for (const step of path) if (step.doorPosition) {
      Object.assign(step,step.doorPosition.offset(.5,0,.5));
    }
  }
  function clear() { path = []; clicked = null; }
  function tick() {
    const at = path[0]?.doorPosition;
    if (!at || !bot.pathfinder.goal || clicked === path[0]) return;
    const b = bot.blockAt(at);
    if (!wooden.test(b?.name) || b.getProperties().open || bot.entity.position.distanceTo(at.offset(.5,0,.5)) > 2.1) return;
    clicked = path[0];
    bot.activateBlock(b).catch(() => {}); // Never toggle again on the same path step.
  }
  bot.on('path_update', update);
  // The plugin replans automatically after a stall. Don't recursively setGoal
  // inside resetPath; goto must reject, not silently report arrival.
  bot.on('path_reset', reason => {
    clear();
    if (reason !== 'stuck' || !bot.pathfinder.goal || ++stalls <= 2) return;
    const goal = bot.pathfinder.goal, ticket = generation;
    queueMicrotask(() => {
      if (ticket === generation && bot.pathfinder.goal === goal) bot.pathfinder.setGoal(null);
    });
  });
  bot.on('goal_updated', () => { generation++; stalls = 0; clear(); });
  bot.on('path_stop', clear);
  bot.prependListener('physicsTick',tick);
}
