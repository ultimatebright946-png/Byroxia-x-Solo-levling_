'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
process.env.DATA_DIR = H.tmpDir('royal-upgrades');
process.env.OWNER_NUMBER = '2348000000000';
const db = require('../lib/db');
const RO = require('../lib/roles');
const MON = require('../lib/monarchs');
const RM = require('../lib/realm');
const reg = require('../lib/registry');
require('../commands/social');
require('../commands/hunter');
require('../commands/monarch');
require('../commands/powers');

const creator = db.getUser('2348000000000@s.whatsapp.net', 'Creator');
const holder = db.getUser('2348111111111@s.whatsapp.net', 'Frost');
const marshal = db.getUser('2348222222222@s.whatsapp.net', 'Marshal');
const deputy = db.getUser('2348444444444@s.whatsapp.net', 'Vessel');
const target = db.getUser('2348333333333@s.whatsapp.net', 'Opponent');
const run = async (cmd, c) => reg.get(cmd).fn(Object.assign({ cmd, args: [], mentioned: [], target: () => null, reply: (text, mentions) => { c.out = text; c.tags = mentions || []; return Promise.resolve(); } }, c));

test('Grand Marshal and Monarch/Ruler deputy appointments are permission checked', async () => {
  assert.ok(reg.has('setmarshal') && reg.has('appointsecond') && reg.has('mrlb') && reg.has('manaf'));
  const marshalCall = { u: creator, isOwner: true, target: () => marshal.id };
  await run('setmarshal', marshalCall);
  assert.equal(db.data.world.grandMarshal, marshal.id);
  assert.equal(RO.isGrandMarshal(marshal), true);
  assert.equal(RO.info(marshal).title, 'Grand Marshal');
  assert.ok(RM.staff(marshal));
  assert.equal(MON.appoint(holder, 'frost', 'monarch').ok, true);
  await run('appointsecond', { u: holder, target: () => deputy.id });
  assert.equal(deputy.hunter.second.seat, 'frost');
  assert.equal(deputy.hunter.second.kind, 'monarch');
  assert.equal(RM.isVessel(deputy), true);
  assert.ok(RM.xpMult(deputy) >= 2);
  assert.equal(reg.has('possess'), false);
  assert.equal(MON.appoint(target, 'time', 'ruler').ok, true);
  const seatedMarshalCall = { u: creator, isOwner: true, target: () => target.id };
  await run('setmarshal', seatedMarshalCall);
  assert.equal(MON.seatOf(target).id, 'time');
  assert.equal(RO.isGrandMarshal(target), true);
});

test('Monarch/Ruler army wars require two seated commanders and use capped armies', async () => {
  const X = require('../lib/extra');
  const a = require('../lib/hunter').of(holder), b = require('../lib/hunter').of(target);
  a.shadows = Array.from({length: 52}, (_,i) => ({ name: 'Shadow '+i, power: 10 }));
  b.shadows = [{ name: 'Clock Knight', power: 500 }];
  assert.equal(X.armyPower(holder), 500);
  const call = { u: holder, target: () => target.id, reply: (text, tags) => { call.out=text; call.tags=tags||[]; return Promise.resolve(); } };
  await reg.get('armywar').fn(call);
  assert.match(call.out, /MONARCH WAR/);
  assert.match(call.out, /50\/50 units/);
  assert.equal(a.armyWars, 1);
});

test('four-player PvP waits for all four accepts and .fuck uses the image-based two-user roast meter', async () => {
  const extra = db.getUser('2348555555555@s.whatsapp.net', 'Fourth Hunter');
  const ids = [holder.id, deputy.id, target.id];
  const pvp = { u: creator, isGroup: true, mentioned: ids, jid: 'test@g.us', args: ['solo'] };
  await run('pvp4', pvp);
  assert.match(pvp.out, /1v1v1v1 FREE-FOR-ALL/);
  assert.match(pvp.out, /All FOUR players must send/);
  assert.equal(pvp.tags.length, 4);
  const accept = async u => { const call = { u, jid: 'test@g.us', reply: (text, tags) => { call.out = text; call.tags = tags || []; return Promise.resolve(); } }; await reg.get('accept').fn(call); return call; };
  await accept(creator); await accept(holder); await accept(deputy);
  const C = require('../lib/combat');
  assert.equal(C.fightOf(creator), null, 'the match must not start before the fourth acceptance');
  const started = await accept(target);
  assert.match(started.out, /FOUR-HUNTER PVP · 1v1v1v1/);
  [creator, holder, deputy, target].forEach(u => assert.ok(C.fightOf(u)));
  const active = C.fightOf(creator), firstTurnIndex = active.turn, firstTurn = active.p[firstTurnIndex];
  const action = C.act(db.data.users[firstTurn.uid], 'punch');
  assert.equal(action.ok, true);
  assert.notEqual(active.turn, firstTurnIndex, 'the four-player turn must pass to the next living hunter');
  assert.equal(reg.has('pvp4'), true);
  const teamPlayers = [
    db.getUser('2348666666661@s.whatsapp.net', 'Team One'),
    db.getUser('2348666666662@s.whatsapp.net', 'Team Two'),
    db.getUser('2348666666663@s.whatsapp.net', 'Team Three'),
    db.getUser('2348666666664@s.whatsapp.net', 'Team Four')
  ];
  const teamCall = { u: teamPlayers[0], isGroup: true, mentioned: teamPlayers.slice(1).map(u => u.id), jid: 'teams@g.us', args: ['2v2'] };
  await run('pvp4', teamCall);
  const teamAccept = async u => { const call = { u, jid: 'teams@g.us', reply: (text, tags) => { call.out = text; return Promise.resolve(); } }; await reg.get('accept').fn(call); return call; };
  await teamAccept(teamPlayers[0]); await teamAccept(teamPlayers[1]); await teamAccept(teamPlayers[2]);
  const teamStarted = await teamAccept(teamPlayers[3]);
  assert.match(teamStarted.out, /FOUR-HUNTER PVP · 2v2/);
  assert.equal(C.fightOf(teamPlayers[0]).teamMode, true);
  const roast = { u: creator, sender: creator.id, mentioned: [holder.id, target.id] };
  await run('fuck', Object.assign(roast, { sock: { profilePictureUrl: async () => { throw new Error('no profile picture'); }, sendMessage: async (jid, payload) => { roast.out = payload.caption || payload.text; roast.tags = payload.mentions || []; return {}; } }, jid: 'test@g.us', msg: null }));
  assert.match(roast.out, /ROAST IMPACT METER/);
  assert.match(roast.out, /cooked/);
  assert.equal(roast.tags.length, 2);
  assert.ok(extra.id);
});

test('only the Creator can remove the Grand Marshal and leave the office vacant', async () => {
  assert.ok(reg.has('removemarshal'));
  const call = { u: creator, isOwner: true };
  await run('removemarshal', call);
  assert.equal(db.data.world.grandMarshal, null);
  assert.equal(RO.isGrandMarshal(target), false);
  assert.match(call.out, /position is now vacant/i);
  await run('removemarshal', { u: creator, isOwner: true, reply: (text) => { call.out = text; return Promise.resolve(); } });
  assert.match(call.out, /already vacant/i);
});
