'use strict';
// Monarchs & Rulers (the 18 moderators) and the Creator. Every privileged command is authorised here, on the server, never by the client.
const reg = require('../lib/registry'), db = require('../lib/db'), H = require('../lib/hunter'), MON = require('../lib/monarchs'), RM = require('../lib/realm'), RO = require('../lib/roles');
const D = require('../lib/dungeons'), Races = require('../lib/races'), Classes = require('../lib/classes'), R = require('../lib/rpg');
const box = (icon, title, lines) => '╭━━〔 ' + icon + ' ' + title + ' 〕━━┈⊷\n' + lines.map(l => '┃ ' + l).join('\n') + '\n╰━━━━━━━━━━━━┈⊷';
const fmt = n => Number(n).toLocaleString('en-US');
const isCreator = c => !!(c.isOwner || (c.u && RO.isOwner(c.u)));
const isStaff = c => isCreator(c) || RM.staff(c.u) || (c.u && RO.isGrandMarshal(c.u));
const hasAuth = (c, perm) => isStaff(c) || !!(c.u.hunter && (c.u.hunter.auth || []).indexOf(perm) > -1);
function tgt(c) { const raw = c.target && c.target(); if (raw) { const id = db.resolve(raw); if (db.data.users[id]) return db.data.users[id]; } const q = c.args.find(a => /^\d{6,}$/.test(a.replace(/\D/g, '')) && a.replace(/\D/g, '').length >= 6); if (q) { const id = db.resolve(q.replace(/\D/g, '') + '@s.whatsapp.net'); if (db.data.users[id]) return db.data.users[id]; } return null; }
const words = c => c.args.filter(a => !/^@/.test(a) && !/^\+?\d{6,}$/.test(a));
const need = (c, ok, msg) => (ok ? null : c.reply('🔒 ' + msg));
const mention = u => [u.id];
const tag = u => '@' + String(u.id).split('@')[0];
const staffOnly = fn => c => (isStaff(c) ? fn(c) : c.reply('🔒 Only a Monarch, a Ruler or the Creator can do that.'));
const creatorOnly = fn => c => (isCreator(c) ? fn(c) : c.reply('🔒 Only the Creator can do that.'));
const GOD = 'The Creator and every Monarch/Ruler hold absolute authority in this world.';

// ---------- appointing the 18 ----------
function seat(c, kind) {
  const t = tgt(c); if (!t) return c.reply('Tag a player. Example: .set' + kind + ' ' + (kind === 'ruler' ? 'time' : 'frost') + ' @player\n' + (kind === 'ruler' ? 'Rulers' : 'Monarchs') + ': ' + MON.SEATS.filter(s => s.kind === kind).map(s => s.id).join(', '));
  const q = words(c).join(' '); const r = RO.setModerator(t, true, c.u, q || undefined, kind);
  return c.reply((r.ok ? '' : '❌ ') + r.msg, mention(t));
}
reg.add(['setmonarch'], 'MONARCH', creatorOnly(c => seat(c, 'monarch')), 'Creator: seat a player as one of the 9 Monarchs', { owner: true, usage: 'setmonarch <title> @player' });
reg.add(['setruler'], 'MONARCH', creatorOnly(c => seat(c, 'ruler')), 'Creator: seat a player as one of the 9 Rulers', { owner: true, usage: 'setruler <title> @player' });
reg.add(['grantmonarch'], 'MONARCH', creatorOnly(c => { const t = tgt(c); if (!t) return c.reply('Tag a player.'); const r = RO.setModerator(t, true, c.u, words(c).join(' ') || undefined); return c.reply((r.ok ? '' : '❌ ') + r.msg, mention(t)); }), 'Creator: seat a player in the next free seat (or a named one)', { owner: true, usage: 'grantmonarch @player [title]' });
reg.add(['removemonarch', 'removeruler', 'dismissmonarch'], 'MONARCH', creatorOnly(c => { const t = tgt(c); if (!t) return c.reply('Tag a player.'); const r = RO.setModerator(t, false, c.u); return c.reply((r.ok ? '' : '❌ ') + r.msg, mention(t)); }), 'Creator: remove a Monarch or Ruler', { owner: true, usage: 'removemonarch @player' });
reg.add(['monarchs', 'rulers', 'seats'], 'MONARCH', c => c.reply(box('🜲', 'monarchs & rulers', MON.SEATS.map(s => (s.kind === 'monarch' ? '🜲 ' : '🜚 ') + s.title + ' — ' + (MON.holderOf(s.id) ? MON.holderOf(s.id).name : 'vacant') + ' (.' + s.cmd + ')'))), 'The 18 Monarchs and Rulers and who holds each seat');
reg.add(['seat', 'monarchinfo'], 'MONARCH', c => { const s = MON.find(c.full) || MON.seatOf(c.u); if (!s) return c.reply('Use: .seat <title>. See .monarchs'); const h = MON.holderOf(s.id); return c.reply(box('🜲', s.title.toLowerCase(), ['Name: ' + s.name, 'Personality: ' + s.personality, 'Aura: ' + s.aura, 'Abilities: ' + s.abilities.join(', '), 'Army: ' + s.army.name + ' (' + s.army.units + ')', 'Authority: ' + s.authority + ' (.' + s.cmd + ')', 'Holder: ' + (h ? h.name : 'vacant')])); }, 'Details of a Monarch or Ruler', { usage: 'seat <title>' });

// ---------- each seat's own authority command ----------
const FX = { lock: t => { t.hunter.lockUntil = Date.now() + 120000; return 'is bound and cannot act for 2 minutes'; }, curse: t => { const x = Math.floor(t.xp * 0.1); t.xp -= x; return 'is cursed and loses ' + x + ' XP'; }, bless: t => { t.hunter.bless = Date.now() + 600000; return 'is blessed: double XP for 10 minutes'; }, heal: t => { if (RM.isDead(t)) { t.hunter.dead = null; } t.rpg.hp = R.stats(t).hp; return 'is healed to full' + ' (and revived if fallen)'; } };
MON.SEATS.forEach(s => reg.add([s.cmd], 'MONARCH', c => {
  const mine = MON.seatOf(c.u), deputy = c.u.hunter && c.u.hunter.second, vs = !!(deputy && deputy.seat === s.id && deputy.kind === s.kind && RM.isDeputy(c.u));
  if (!isCreator(c) && !(mine && mine.id === s.id) && !vs) return c.reply('🔒 That authority belongs to the *' + s.title + '* (' + s.name + ').');
  const t = tgt(c) || (s.fx === 'bless' || s.fx === 'heal' ? c.u : null); if (!t) return c.reply('Tag a target: .' + s.cmd + ' @player');
  if (RM.staff(t) && s.fx !== 'bless' && s.fx !== 'heal') return c.reply('Another Monarch cannot be touched by that.');
  if (vs && !mine) { const cd = c.u.hunter.vcd || 0; if (Date.now() < cd) return c.reply('⏳ A vessel can use this once every 5 minutes.'); c.u.hunter.vcd = Date.now() + 300000; }
  H.of(t); const what = FX[s.fx](t); db.save(); MON.log('authority', t, c.u, s.cmd);
  return c.reply('「' + s.title.toUpperCase() + '」\n\n' + s.name + ' invokes *' + s.authority + '*.\n' + tag(t) + ' ' + what + '.', mention(t));
}, s.authority + ' (' + s.title + ' only)', { usage: s.cmd + ' @player' }));

reg.add(['hunterlog'], 'MONARCH', staffOnly(c => { const l = (db.data.hunterLog || []).slice(-15).reverse(); return c.reply(box('📜', 'system log', l.length ? l.map(x => new Date(x.t).toISOString().slice(5, 16).replace('T', ' ') + ' ' + x.k + ' ' + (x.to || '') + (x.by ? ' by ' + x.by : '') + (x.n ? ' (' + x.n + ')' : '')) : ['Empty.'])); }), 'Staff: recent appointments and authority actions');

// ---------- absolute control ----------
reg.add(['grantxp', 'givexp'], 'CREATOR', creatorOnly(c => { const t = tgt(c), n = Math.floor(Number(words(c).pop())); if (!t || !(n > 0)) return c.reply('Use: .grantxp @player <amount>'); const before = t.level; t.xp += n; let up = 0; while (t.xp >= t.xpNeeded && t.level < RM.LEVEL_CAP) { t.xp -= t.xpNeeded; t.level++; t.xpNeeded = db.xpFor(t.level); up++; } db.save(); return c.reply('✨ Granted ' + fmt(n) + ' XP to ' + tag(t) + (up ? ' (level ' + before + ' → ' + t.level + ')' : '') + '.', mention(t)); }), 'Staff: grant XP', { usage: 'grantxp @player <amount>' });
reg.add(['grantmoney', 'givegold'], 'CREATOR', creatorOnly(c => { const t = tgt(c), args = words(c); const kind = /^(gold|stones|tokens|crystals)$/i.test(args[args.length - 1]) ? args.pop().toLowerCase() : 'gold'; const amt = Math.floor(Number(args[args.length - 1])); if (!t || !(amt > 0)) return c.reply('Use: .grantmoney @player <amount> [gold|stones|tokens|crystals]'); const h = H.of(t); if (kind === 'gold') db.money(t, amt, 'grant', 'Granted by ' + c.u.name); else h.cur[kind] = (h.cur[kind] || 0) + amt; db.save(); return c.reply('💰 Granted ' + fmt(amt) + ' ' + kind + ' to ' + tag(t) + '.', mention(t)); }), 'Staff: grant Gold, Mana Stones, Tokens or Crystals', { usage: 'grantmoney @player <amount> [gold|stones|tokens|crystals]' });
reg.add(['setlevel'], 'CREATOR', creatorOnly(c => { const t = tgt(c) || c.u, n = Math.floor(Number(words(c).pop())); if (!(n >= 1)) return c.reply('Use: .setlevel <1-' + RM.LEVEL_CAP + '> [@player]'); if (RM.staff(t) && !isCreator(c)) return c.reply('Only the Creator can change a Monarch.'); t.level = Math.min(RM.LEVEL_CAP, n); t.xp = 0; t.xpNeeded = db.xpFor(t.level); db.save(); return c.reply('🎚️ ' + tag(t) + ' is now level *' + t.level + '*.', mention(t)); }), 'Staff: set a level', { usage: 'setlevel <level> [@player]' });
reg.add(['setrank'], 'CREATOR', creatorOnly(c => { const t = tgt(c), q = (words(c)[0] || '').toUpperCase().replace('-RANK', ''), r = H.RANKS.find(x => x.id === q); if (!t || !r || r.id === 'U') return c.reply('Use: .setrank @player <E|D|C|B|A|S>'); t.level = r.lvl; t.xp = 0; t.xpNeeded = db.xpFor(t.level); db.save(); return c.reply('🎖️ ' + tag(t) + ' is now *' + r.name + '* (level ' + r.lvl + ').', mention(t)); }), 'Staff: set a hunter rank', { usage: 'setrank @player <E-S>' });
reg.add(['setrace'], 'CREATOR', creatorOnly(c => { const t = tgt(c), ra = Races.get(words(c).join(' ')); if (!t || !ra) return c.reply('Use: .setrace @player <race>. Races: ' + Races.LIST.map(r => r.id).join(', ')); const h = H.of(t); h.race = ra.id; db.save(); return c.reply(ra.icon + ' ' + tag(t) + ' is now a *' + ra.name + '*.', mention(t)); }), 'Staff: set a hunter race', { usage: 'setrace @player <race>' });
reg.add(['setclass'], 'CREATOR', creatorOnly(c => { const t = tgt(c), cl = Classes.get(words(c).join(' ')); if (!t || !cl) return c.reply('Use: .setclass @player <class>. See .classes'); H.of(t).cls = cl.id; db.save(); return c.reply(cl.icon + ' ' + tag(t) + ' is now a *' + cl.name + '*.', mention(t)); }), 'Staff: set a hunter class', { usage: 'setclass @player <class>' });
reg.add(['grantpower', 'powerup'], 'CREATOR', creatorOnly(c => { const t = tgt(c), a = words(c), n = Math.floor(Number(a[1])), st = (a[0] || '').toLowerCase().replace('sense', 'eva'); if (!t || !(n !== 0) || ['str', 'agi', 'int', 'vit', 'def', 'eva'].indexOf(st) === -1) return c.reply('Use: .grantpower @player <str|agi|int|vit|def|sense> <amount>'); const h = H.of(t); h.bonus = h.bonus || {}; h.bonus[st] = (h.bonus[st] || 0) + n; db.save(); return c.reply('⚡ ' + tag(t) + ' gains ' + n + ' permanent ' + st.toUpperCase() + '.', mention(t)); }), 'Staff: permanently add to a stat', { usage: 'grantpower @player <stat> <amount>' });
reg.add(['heal', 'restore'], 'MONARCH', staffOnly(c => { const t = tgt(c) || c.u; H.of(t); t.hunter.dead = null; t.hunter.lockUntil = 0; t.rpg.hp = R.stats(t).hp; db.save(); return c.reply('💚 ' + tag(t) + ' is restored to full health.', mention(t)); }), 'Staff: heal and cleanse a hunter', { usage: 'heal [@player]' });
reg.add(['monitor', 'inspect'], 'MONARCH', staffOnly(c => { const t = tgt(c); if (!t) return c.reply('Use: .monitor @player'); const v = H.view(t), h = H.of(t); return c.reply(box('👁️', 'monitoring ' + t.name, ['Level ' + t.level + ' · ' + v.rank + ' · ' + v.race + ' · ' + v.cls, 'HP ' + v.hp + ' · STR ' + v.str + ' AGI ' + v.agi + ' INT ' + v.int + ' VIT ' + v.vit, 'Power ' + v.power + ' · Wins ' + h.wins + ' · Kills ' + h.kills + ' · Dungeons ' + (h.dungeons || 0), 'Gold ' + fmt(t.coins) + ' · Stones ' + (h.cur.stones || 0), 'Deputy: ' + (h.second ? ((h.second.kind === 'monarch' ? 'Vessel' : 'Regent') + ' to ' + h.second.seat) : 'no') + ' · Dead: ' + (RM.isDead(t) ? 'yes' : 'no')])); }), 'Staff: inspect a hunter', { usage: 'monitor @player' });
reg.add(['summonarmy', 'army'], 'MONARCH', staffOnly(c => { const s = MON.seatOf(c.u) || MON.SEATS[8]; return c.reply('「' + s.title.toUpperCase() + '」\n\n' + s.name + ' summons *' + s.army.name + '* (' + s.army.units + ').\n' + s.aura + ' fills the air. The army stands ready.'); }), 'Monarch: summon your army');
reg.add(['announce', 'systemmsg'], 'MONARCH', staffOnly(c => { const t = c.full; if (!t) return c.reply('Use: .announce <message>'); return c.reply('「SYSTEM ANNOUNCEMENT」\n\n' + t + '\n\n— ' + ((MON.seatOf(c.u) || {}).title || 'The Creator')); }), 'Staff: official System announcement here', { usage: 'announce <message>' });
reg.add(['control'], 'MONARCH', staffOnly(c => {
  const sub = (c.args[0] || '').toLowerCase(), t = tgt(c);
  if (sub === 'dungeon') { const id = c.args[1], act = (c.args[2] || '').toLowerCase(), d = D.active().find(x => x.id === id); if (!d) return c.reply('Use: .control dungeon <id> remove|extend'); if (act === 'remove') { d.expires = 0; db.save(); return c.reply('🌀 Dungeon ' + id + ' closed.'); } if (act === 'extend') { d.expires += 3600000; db.save(); return c.reply('🌀 Dungeon ' + id + ' extended by 1 hour.'); } return c.reply('remove or extend'); }
  if (!t || ['seal', 'unseal', 'cleanse', 'revive', 'reset'].indexOf(sub) === -1) return c.reply('Use: .control @player seal|unseal|cleanse|revive|reset\n.control dungeon <id> remove|extend\n' + GOD);
  if (RM.staff(t) && !isCreator(c)) return c.reply('You cannot control another Monarch.'); const h = H.of(t);
  if (sub === 'seal') { h.lockUntil = Date.now() + 600000; } if (sub === 'unseal' || sub === 'cleanse') { h.lockUntil = 0; } if (sub === 'revive') h.dead = null; if (sub === 'reset') { h.lockUntil = 0; h.dead = null; delete h.vessel; h.bless = 0; }
  db.save(); MON.log('control', t, c.u, sub); return c.reply('🜲 ' + sub.toUpperCase() + ' applied to ' + tag(t) + '.', mention(t));
}), 'Staff: seal, unseal, revive or reset a hunter; close dungeons', { usage: 'control @player seal|unseal|cleanse|revive|reset' });
reg.add(['spawndungeon', 'opengate'], 'MONARCH', staffOnly(c => { const r = D.find(c.args[0] || 'E'); if (!r) return c.reply('Ranks: ' + D.RANKS.map(x => x.id).join(', ')); const d = D.spawn(r, { jid: c.jid, name: c.isGroup ? (c.groupName || 'this group') : 'a private pocket' }, c.u.name); return c.reply(D.announce(d)); }), 'Staff: open a dungeon of ANY rank here', { usage: 'spawndungeon <E|D|C|B|A|S|SS|N>' });
reg.add(['spawnboss', 'worldboss'], 'MONARCH', staffOnly(c => { const r = D.find(c.args[0] || 'S'); if (!r) return c.reply('Use: .spawnboss <rank>'); const d = D.spawn(r, { jid: c.jid, name: c.isGroup ? 'this group' : 'a private pocket' }, c.u.name); return c.reply('「WORLD BOSS DETECTED」\n\n*' + r.boss + '* has broken through into ' + d.where + '.\nThreat Level: ' + D.threat(r) + '\nSeveral hunters are needed. Enter with *.enter ' + d.id + '* (every hunter who clears it is rewarded).'); }), 'Staff: spawn a boss dungeon', { usage: 'spawnboss <rank>' });
reg.add(['spawn'], 'MONARCH', c => reg.get('spawndungeon').fn(c), 'Staff: alias of spawndungeon');
reg.add(['worldevent', 'event'], 'MONARCH', staffOnly(c => { const k = (c.args[0] || '').toLowerCase(), w = db.data.world = db.data.world || {};
  if (k === 'doublexp') { w.xpBoost = Date.now() + 2 * 3600000; db.save(); return c.reply('「WORLD EVENT」\n\n*DOUBLE XP* is active for 2 hours. Hunt, hunters.'); }
  if (k === 'invasion') { const d = D.spawn('S', { jid: c.jid, name: 'this group' }, c.u.name); return c.reply('「WORLD EVENT: INVASION」\n\n' + D.announce(d)); }
  if (k === 'manatide') { Object.values(db.data.users).forEach(u => { if (u.hunter && u.hunter.v) u.hunter.cur.stones = (u.hunter.cur.stones || 0) + 10; }); db.save(); return c.reply('「WORLD EVENT」\n\n*MANA TIDE*: every registered hunter received 10 Mana Stones.'); }
  return c.reply('Events: doublexp, invasion, manatide'); }), 'Staff: start a world event', { usage: 'worldevent <doublexp|invasion|manatide>' });

// ---------- the Creator ----------
// ---------- Grand Marshal, Vessels and Regents ----------
function world() { return db.data.world || (db.data.world = {}); }
function secondOf(seatId) { return Object.values(db.data.users).find(u => u.hunter && u.hunter.second && u.hunter.second.seat === seatId) || null; }
function deputyOf(u) { return u && u.hunter && u.hunter.second || null; }
function isGrandMarshal(u) { return !!(u && world().grandMarshal === u.id); }
reg.add(['setmarshal'], 'MONARCH', creatorOnly(c => {
  const t = tgt(c); if (!t) return c.reply('Use: .setmarshal @player');
  if (isCreator({u:t})) return c.reply('The Creator already holds the highest office. A seated Monarch or Ruler may also serve as Grand Marshal.');
  const old = world().grandMarshal; if (old && db.data.users[old] && db.data.users[old].hunter) delete db.data.users[old].hunter.grandMarshal;
  H.of(t).grandMarshal = true; world().grandMarshal = t.id; db.save();
  return c.reply('⚔️ @' + t.id.split('@')[0] + ' is now the *GRAND MARSHAL* — the Creator’s second-in-command.', [t.id]);
}), 'Creator: appoint your Grand Marshal', { owner: true, usage: 'setmarshal @player' });
reg.add(['removemarshal', 'dismissmarshal'], 'MONARCH', creatorOnly(c => {
  const id = world().grandMarshal;
  if (!id) return c.reply('⚔️ The Grand Marshal position is already vacant.');
  const t = db.data.users[id];
  world().grandMarshal = null;
  if (t && t.hunter) delete t.hunter.grandMarshal;
  db.save();
  return c.reply('⚔️ The Grand Marshal appointment has been revoked. The position is now vacant.' + (t ? '\nFormer Grand Marshal: ' + tag(t) : ''), t ? mention(t) : []);
}), 'Creator: remove the current Grand Marshal and leave the office vacant', { owner: true, usage: 'removemarshal' });
reg.add(['grandmarshal', 'marshal'], 'MONARCH', c => {
  const id = world().grandMarshal, t = id && db.data.users[id];
  return c.reply('⚔️ *GRAND MARSHAL*\n' + (t ? '@' + t.id.split('@')[0] + ' · ' + t.name : 'Position vacant.'), t ? [t.id] : []);
}, 'Show the Grand Marshal');
reg.add(['appointsecond', 'setsecond', 'appointdeputy'], 'MONARCH', c => {
  const t = tgt(c); if (!t) return c.reply('Use: .appointsecond @player [seat-id]');
  let seat = MON.seatOf(c.u);
  if (isCreator(c)) { const q = words(c).join(' '); seat = q ? MON.find(q) : null; if (!seat) return c.reply('Creator usage: .appointsecond @player <seat-id>. Seats: ' + MON.SEATS.map(x => x.id).join(', ')); }
  else if (!seat) return c.reply('Only a Monarch/Ruler can appoint their own second-in-command.');
  if (MON.seatOf(t) || isGrandMarshal(t) || isCreator({u:t})) return c.reply('That player already holds a higher office.');
  if (deputyOf(t)) return c.reply('That player is already a second-in-command to ' + deputyOf(t).seat + '. Remove that appointment first.');
  const existing = secondOf(seat.id); if (existing && existing.id !== t.id) return c.reply('This seat already has a second-in-command: ' + existing.name + '. Remove them first with .removesecond.');
  H.of(t).second = { seat: seat.id, kind: seat.kind, appointedBy: c.u.id, at: Date.now() }; db.save();
  const title = seat.kind === 'monarch' ? 'VESSEL' : 'REGENT';
  return c.reply('「COURT APPOINTMENT」\n\n@' + t.id.split('@')[0] + ' is appointed *' + title + '* — second-in-command to the ' + seat.title + '.', [t.id]);
}, 'A Monarch/Ruler appoints their own deputy; Creator may appoint for any seat', { usage: 'appointsecond @player [seat-id]' });
reg.add(['removesecond', 'dismisssecond'], 'MONARCH', c => {
  const t = tgt(c); let seat = MON.seatOf(c.u);
  if (isCreator(c)) { if (t && deputyOf(t)) seat = MON.find(deputyOf(t).seat); else { const q = words(c).join(' '); seat = q ? MON.find(q) : null; } }
  if (!seat) return c.reply('Only the seat holder or Creator can remove a deputy. Use .removesecond @player (Creator) or .removesecond (seat holder).');
  const deputy = t && deputyOf(t) && deputyOf(t).seat === seat.id ? t : secondOf(seat.id);
  if (!deputy) return c.reply('That seat has no second-in-command.');
  delete deputy.hunter.second; db.save();
  return c.reply('「COURT DISMISSAL」\n@' + deputy.id.split('@')[0] + ' is no longer second-in-command to ' + seat.title + '.', [deputy.id]);
}, 'Seat holder or Creator: dismiss a deputy', { usage: 'removesecond [@player|seat-id]' });
reg.add(['mysecond', 'secondincommand'], 'MONARCH', c => {
  const mine = MON.seatOf(c.u), ownDeputy = deputyOf(c.u), dep = mine ? secondOf(mine.id) : null;
  if (isGrandMarshal(c.u)) return c.reply('⚔️ You are the *GRAND MARSHAL*, the Creator’s second-in-command.');
  if (ownDeputy) { const seat = MON.find(ownDeputy.seat); return c.reply('You are the *' + (ownDeputy.kind === 'monarch' ? 'VESSEL' : 'REGENT') + '* and second-in-command to *' + (seat ? seat.title : ownDeputy.seat) + '*.'); }
  if (!mine) return c.reply('You do not hold a royal second-in-command appointment.');
  return c.reply(mine.title + ' second-in-command: ' + (dep ? (mine.kind === 'monarch' ? 'VESSEL' : 'REGENT') + ' — @' + dep.id.split('@')[0] + ' (' + dep.name + ')' : 'Position vacant.'), dep ? [dep.id] : []);
}, 'View your second-in-command or appointment');
reg.add(['vessels'], 'MONARCH', c => { const v = MON.vessels(); return c.reply(box('🩸', 'VESSELS', v.length ? v.map(u => { const seat=MON.find(u.hunter.second.seat); return u.name+' — second to '+(seat?seat.title:u.hunter.second.seat); }) : ['No Monarch Vessels appointed.'])); }, 'List Monarchs’ Vessels');
reg.add(['regents'], 'MONARCH', c => { const v = Object.values(db.data.users).filter(u => u.hunter && u.hunter.second && u.hunter.second.kind === 'ruler'); return c.reply(box('🏛️', 'REGENTS', v.length ? v.map(u => { const seat=MON.find(u.hunter.second.seat); return u.name+' — second to '+(seat?seat.title:u.hunter.second.seat); }) : ['No Ruler Regents appointed.'])); }, 'List Rulers’ Regents');
reg.add(['mrlb', 'monarchboard'], 'MONARCH', c => {
  const X = require('../lib/extra');
  const list = MON.holders().map(u => ({u, army: X.armyPower(u)})).sort((a,b) => b.army-a.army || H.power(b.u)-H.power(a.u));
  return c.reply(box('🏆', 'MONARCH & RULER LEADERBOARD', list.length ? list.map((x,i) => (i+1)+'. '+MON.seatOf(x.u).title+' — '+x.u.name+' · Army '+x.army+' · '+Math.min((x.u.hunter.shadows||[]).length,50)+'/50 units') : ['No Monarchs or Rulers have been appointed.']));
}, 'Separate leaderboard for Monarchs and Rulers');
reg.add(['manaf', 'groupmana'], 'MONARCH', async c => {
  if (!c.isGroup) return c.reply('Use .manaf inside a group.');
  const meta = await require('../lib/groups').meta(c.sock, c.jid, true).catch(() => null), ps = (meta && meta.participants) || [];
  let total = 0, count = 0, infinite = 0;
  ps.forEach(p => { const id = p.phoneNumber || p.jid || p.id; if (!id) return; const u = db.data.users[db.resolve(id)]; if (!u || !u.hunter || !u.hunter.v) return; const h = H.of(u); if (H.mon(u)) infinite++; else { total += Number(h.manaPool)||0; count++; } });
  db.save();
  return c.reply(box('🔵', 'GROUP MANA FIELD', ['Group: '+((meta&&meta.subject)||'This group'), 'Hunters scanned: '+(count+infinite)+' / '+ps.length+' group members', 'Finite mana total: '+fmt(total)+' MP', 'Average per finite-mana hunter: '+fmt(count ? Math.round(total/count) : 0)+' MP', 'Monarch/Ruler infinite pools: '+infinite, 'Group mana reading updated live.']));
}, 'Scan the current group’s mana pools', { usage: 'manaf' });

reg.add(['creator', 'creatorpanel'], 'CREATOR', creatorOnly(c => { const users = Object.values(db.data.users); return c.reply(box('👑', 'the creator', ['Hunters: ' + users.filter(u => u.hunter && u.hunter.v).length, 'Monarchs/Rulers: ' + MON.holders().length + '/18', 'Open dungeons: ' + D.active().length, 'Vessels: ' + Object.values(db.data.users).filter(u => u.hunter && u.hunter.second && u.hunter.second.kind === 'monarch').length, 'Next dungeon: ' + Math.max(0, Math.ceil((((db.data.world || {}).nextSpawn || 0) - Date.now()) / 60000)) + ' min', 'Maintenance: ' + ((db.data.world || {}).locked ? 'ON' : 'off'), '', '.setmonarch .setruler .grantmonarch .removemonarch .grantauthority', '.godmode .giveall .setall .resetworld .shutdown .broadcast .saveall .github'])); }), 'Creator: control panel', { owner: true });
reg.add(['godmode'], 'CREATOR', creatorOnly(c => { const h = H.of(c.u); h.god = !h.god; db.save(); return c.reply(h.god ? '👑 GOD MODE: ON. You cannot be defeated.' : '👑 God mode off.'); }), 'Creator: toggle invincibility', { owner: true });
reg.add(['giveall'], 'CREATOR', creatorOnly(c => { const t = tgt(c) || c.u, h = H.of(t); h.weapons = D.WEAPONS.map(w => ({ id: w.id, name: w.name, rarity: w.rarity, atk: w.atk })); h.weapon = 'monarchblade'; h.minerals = {}; Object.keys(D.MINERALS).forEach(k => { h.minerals[k] = 99; }); h.cur.stones = 9999; h.cur.tokens = 999; h.cur.crystals = 999; H.skillList(t).forEach(s => { h.skills[s.id] = 10; }); db.save(); return c.reply('🎁 ' + tag(t) + ' received every weapon, 99 of every mineral, currencies and max skills.', mention(t)); }), 'Creator: give everything to a player', { owner: true, usage: 'giveall [@player]' });
reg.add(['setall'], 'CREATOR', creatorOnly(c => { const t = tgt(c) || c.u, n = Math.floor(Number(words(c).pop())) || RM.LEVEL_CAP, h = H.of(t); t.level = Math.min(RM.LEVEL_CAP, n); t.xp = 0; t.xpNeeded = db.xpFor(t.level); h.spent = 0; ['str', 'agi', 'int', 'vit', 'def', 'eva'].forEach(k => { h.attr[k] = 50; }); t.rpg.hp = R.stats(t).hp; db.save(); return c.reply('🎚️ ' + tag(t) + ' set to level ' + t.level + ' with maxed base stats.', mention(t)); }), 'Creator: set level and base stats at once', { owner: true, usage: 'setall [@player] [level]' });
reg.add(['grantauthority'], 'CREATOR', creatorOnly(c => { const t = tgt(c), p = (words(c)[0] || '').toLowerCase(); const OK = ['spawn', 'grant', 'announce', 'control', 'broadcast']; if (!t || OK.indexOf(p) === -1) return c.reply('Use: .grantauthority @player <' + OK.join('|') + '>'); const h = H.of(t); h.auth = h.auth || []; if (h.auth.indexOf(p) === -1) h.auth.push(p); db.save(); return c.reply('🗝️ ' + tag(t) + ' may now use "' + p + '" authority.', mention(t)); }), 'Creator: delegate one authority to a hunter', { owner: true, usage: 'grantauthority @player <permission>' });
reg.add(['resetworld'], 'CREATOR', creatorOnly(c => { if ((c.args[0] || '').toLowerCase() !== 'confirm') return c.reply('⚠️ This clears all dungeons, events and logs (players are NOT touched). Confirm with *.resetworld confirm*'); const w = db.data.world = {}; db.data.hunterLog = []; db.save(); return c.reply('🌍 The world has been reset. Hunters and their progress are untouched.'); }), 'Creator: reset dungeons, events and logs (not players)', { owner: true });
reg.add(['shutdown'], 'CREATOR', creatorOnly(c => { const w = db.data.world = db.data.world || {}; if ((c.args[0] || '').toLowerCase() === 'restart') { db.save(); c.reply('🔄 Restarting the Architect…'); setTimeout(() => process.exit(0), 1500); return; } w.locked = !w.locked; db.save(); return c.reply(w.locked ? '🌑 The Architect is dormant. Only the Creator can command it. Use .shutdown again to wake it. (.shutdown restart restarts the process.)' : '🌕 The Architect is awake.'); }), 'Creator: put the bot to sleep / wake it / restart', { owner: true, usage: 'shutdown [restart]' });
