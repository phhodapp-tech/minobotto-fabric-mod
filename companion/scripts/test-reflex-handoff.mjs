import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {EventEmitter} from 'node:events';
import {Vec3} from 'vec3';
import mineflayer from 'mineflayer';
import pf from 'mineflayer-pathfinder';

test('real reflex handlers: follow → dismissed/own work → stay → recall; damage must identify a player', async t => {
  const dir=fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(),'mino-handoff-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>({message:{content:'Okay!'}})}));
  process.env.HERMES_HOME=dir;
  const mc=path.join(dir,'minecraft');fs.mkdirSync(mc);fs.writeFileSync(path.join(mc,'server.json'),JSON.stringify({cheats:false}));
  const ticks={},goals=[];
  t.mock.method(globalThis,'setInterval',(fn,ms)=>{ticks[ms]=fn;return 1;});
  t.mock.method(globalThis,'setTimeout',()=>1);
  const bot=Object.assign(new EventEmitter(),{ username:'MinoBotto',health:20,food:20,entity:{id:1,position:new Vec3(0,64,0)},
    players:{Alex:{entity:{id:2,type:'player',username:'Alex',position:new Vec3(15,64,0),isValid:true}}},entities:{},game:{gameMode:'survival'},
    inventory:{items:()=>[],slots:[]}, chat(){}, loadPlugin(){},setControlState(){},clearControlStates(){},lookAt:async()=>{},
    collectBlock:{cancelTask(){}},pathfinder:{setMovements(){},stop(){},setGoal(g){goals.push(g)},isMoving:()=>false,goto:async()=>{}},findBlock:()=>null,findBlocks:()=>[] });
  t.mock.method(pf,'Movements',class { constructor(){ this.openable=new Set(); } });
  t.mock.method(mineflayer,'createBot',()=>bot);
  await import('./reflex.mjs');bot.emit('spawn');
  const events=()=>fs.readFileSync(path.join(mc,'events.jsonl'),'utf8').trim().split('\n').map(l=>JSON.parse(l));
  const chat=text=>bot.emit('chat','Alex',text);
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  chat('zeig dein Inventar und dann zeig dein Inventar'); await settle();
  assert.deepEqual(events().find(e=>e.action==='instruction_plan')?.result?.results.map(x=>x.action),['inventory','inventory']);
  chat('komm'); assert.ok(goals.at(-1));
  chat('danke, du bist jetzt frei du kannst machen was du wildst folge mir nicht mehr solange bis ich komm sage');
  assert.ok(events().some(e=>e.action==='own_work'));
  const idx=goals.length;ticks[1500]();await settle();
  assert.ok(events().some(e=>e.type==='did' && ['own_scout','house_expand'].includes(e.action)));
  assert.ok(!goals.slice(idx).some(g=>g?.entity===bot.players.Alex.entity));
  chat('warte hier');ticks[1500](); assert.equal(goals.at(-1),null);
  chat('komm');assert.ok(goals.at(-1));
  chat('berserker modus');await settle();bot.players.Alex.entity.position.x=2;
  bot.health=18;bot.emit('health');bot.health=16;bot.emit('health');
  assert.ok(!events().some(e=>e.type==='berserker_warn'));
  bot.emit('entityHurt',bot.entity,bot.players.Alex.entity);assert.ok(events().some(e=>e.type==='berserker_warn'));
  chat('beruhige dich wieder');assert.ok(events().some(e=>e.type==='berserker' && e.state==='off'));
  chat('berserker modus');await settle();bot.emit('death');assert.ok(events().some(e=>e.type==='berserker' && e.reason==='death'));
});
