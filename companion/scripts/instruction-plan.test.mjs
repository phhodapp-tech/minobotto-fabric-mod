import test from 'node:test';
import assert from 'node:assert/strict';
import {intentOf, eatNow, showInventory} from './tasks.mjs';

test('dismissal releases follow for own work; no dismissal of helpers or staying put', () => {
  for (const text of ['geh weg', 'geh mal bitte weg', 'lass mich in Ruhe', 'mach dein eigenes Ding', 'arbeite alleine weiter', 'verschwinde', 'hau ab'])
    assert.equal(intentOf(text)?.action, 'own_work', text);
  assert.equal(intentOf('kinderbots wegschicken').action, 'dismiss_bots');
  assert.equal(intentOf('folge mir nicht').action, 'stay');
});
test('negations guard early routes, including polite requests and TNT', () => {
  for (const text of ['zünde kein TNT', 'kannst du bitte nicht schießen', 'bau keine Brücke', 'nicht ins Boot', 'geh nicht weg', 'ruf keine kinderbots'])
    assert.equal(intentOf(text)?.action, 'ack_negation', text);
  assert.equal(intentOf('nicht mehr folgen').action, 'stay');
});
test('compound German executes actual body routines in source order', async () => {
  const {extractInstructionPlan, executeInstructionPlan} = await import('./instruction-plan.mjs').catch(() => ({}));
  assert.equal(typeof executeInstructionPlan, 'function', 'missing executable plans');
  const plan = extractInstructionPlan('Iss ein Brot, und dan zeig mir dein Inventar');
  const items = [{name:'bread',count:1}], said = [], bot = {
    food:10, inventory:{items:()=>items}, equip: async it => assert.equal(it.name, 'bread'),
    consume:async()=>items.pop(),
  };
  const result = await executeInstructionPlan(plan, {eat:step=>eatNow(bot,s=>said.push(s),{preferred:step.arg}), inventory:()=>showInventory(bot,s=>said.push(s))});
  assert.equal(result.status, 'done');
  assert.deepEqual(result.results.map(r=>r.action), ['eat','inventory']);
  assert.equal(result.results[1].result.summary,'leer');
});
test('stop/interruption prevents the next body action, even while the first is awaiting', async () => {
  const {extractInstructionPlan, executeInstructionPlan} = await import('./instruction-plan.mjs');
  const gate = Promise.withResolvers(); let live=true, calls=[];
  const run = executeInstructionPlan(extractInstructionPlan('hol Holz und dann schlaf'), {
    wood: async (_,signal)=>{calls.push('wood');await gate.promise;assert.equal(signal(),false);return {gained:1}},
    sleep:()=>{calls.push('sleep')}
  }, ()=>live);
  live=false;gate.resolve(); assert.equal((await run).status,'cancelled');
  assert.deepEqual(calls,['wood']);
});
test('invalid plans and unregistered actions are rejected in full before any body call', async () => {
  const {extractInstructionPlan:parse, executeInstructionPlan:run} = await import('./instruction-plan.mjs');
  let calls=0; const wood = ()=>{calls++;return {gained:1}};
  for(const plan of [parse('hol Holz; verflimse die Wiese'),parse('hol Holz und dann schlaf'),parse(Array(9).fill('hol Holz').join('; ')),
    {kind:'plan',steps:[{action:'wood',raw:'hol Holz',count:-7},{action:'wood',raw:'hol Holz'}]},
    {kind:'plan',steps:[{action:'wood',raw:'hol Holz'},{action:'constructor',raw:'constructor'}]},
    {kind:'plan',steps:[{action:'wood',raw:'hol Holz'},{action:'wood',raw:'zünde kein TNT'}]}])
    assert.equal((await run(plan,{wood})).status,'invalid');
  assert.equal(calls,0);
});
test('resolve delivery to the gathered resource, never generic loot; skip negated actions', async () => {
  const {extractInstructionPlan:parse, executeInstructionPlan:run} = await import('./instruction-plan.mjs');
  const plan=parse('Hol Holz, aber zünde kein TNT und dann gib es mir'); let delivered;
  const result=await run(plan,{wood:()=>({gained:3}), give:s=>{delivered=s.arg;return {given:3}}});
  assert.equal(result.status,'done');assert.equal(delivered,'wood');
  assert.equal(parse('Gib es mir und dann schlaf').kind,'invalid');
});
test('an unsuccessful body result stops dependent steps; does not report a completed plan', async () => {
  const {extractInstructionPlan:parse, executeInstructionPlan:run} = await import('./instruction-plan.mjs');
  for(const [text, action, result] of [['Hol Holz','wood',{gained:0,got:23}],['iss Brot','eat',{ate:false,reason:'no_food'}],['crafte eine Spitzhacke','craft_item',{made:[]}],['hol Stein','mine',{got:2,dug:2,gainedStone:0,gainedOre:0}]]) {
    let slept=false; const outcome=await run(parse(text+' und dann schlaf'),{[action]:()=>result,sleep:()=>{slept=true}});
    assert.equal(outcome.status,'failed',text);assert.equal(slept,false);
  }
});
test('compound routing does not hijack chat, vocatives, knowledge questions or negate only half a noun list',async()=>{
  const {extractInstructionPlan:p}=await import('./instruction-plan.mjs');
  for(const t of ['hallo und guten Morgen','MinoBotto, hol Holz','das bet ist frei und es ist nacht','wie bekomme ich Holz und Stein?','danke, das war nett']) assert.equal(p(t),null,t);
  for(const t of ['hol kein Holz und Stein','wenn ich Holz hole, dann schlaf','er sagte: hol Holz und dann schlaf']) assert.notEqual(p(t)?.kind,'plan',t);
  assert.deepEqual(p('Minobotto, hol Holz und leg es in die Kiste').steps.map(s=>s.action),['wood','chest']);
});
test('production adapter executes the plan without the LLM and supports a bounded come-back step', async()=>{
  const planApi=await import('./instruction-plan.mjs'); assert.equal(typeof planApi.makePlanHandlers,'function');
  const {Vec3}=await import('vec3'); const target=new Vec3(10,64,10); const bot={entity:{position:new Vec3(0,64,0)},inventory:{items:()=>[]},players:{Alex:{entity:{position:target}}},pathfinder:{goto:async()=>{bot.entity.position=target}}};
  const plan=planApi.extractInstructionPlan('komm zu mir und dann zeig dein Inventar');
  const result=await planApi.executeInstructionPlan(plan,planApi.makePlanHandlers({bot,say:()=>{},username:'Alex'}));
  assert.equal(result.status,'done');assert.deepEqual(result.results.map(r=>r.action),['follow','inventory']);
});
test('stop inside compound preempts all pending work rather than running earlier clauses', async()=>{
  const {extractInstructionPlan:p}=await import('./instruction-plan.mjs');
  assert.deepEqual(p('hol Holz und dann stopp'),{kind:'control',action:'stop'});
  assert.deepEqual(p('geh weg und mach dein Ding'),{kind:'control',action:'own_work'});
  assert.deepEqual(p('warte hier und dann hol Holz'),{kind:'control',action:'stay'});
});
test('rejects inherited negation, ungrounded counts, alternatives and unsafe ambiguous give', async()=>{
  const {extractInstructionPlan:p}=await import('./instruction-plan.mjs');
  for(const t of ['kein Holz hacken und Stein abbauen','hol 99999 Holz und geh schlafen', 'hol Holz und gib mir die Laterne','hol Holz und gib es mir oder wirf es weg','bau eine Brücke ohne TNT und dann schlafen'])
    assert.notEqual(p(t)?.kind,'plan',t);
  assert.deepEqual(p('Hol Holz, danach Stein abbauen und geh schlafen').steps.map(s=>s.action),['wood','mine','sleep']);
});
