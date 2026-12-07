'use strict';
// Monarch/Ruler powers + extra Solo Leveling commands.
const reg = require('../lib/registry'), db = require('../lib/db'), H = require('../lib/hunter'), MON = require('../lib/monarchs'), RO = require('../lib/roles'), RM = require('../lib/realm');
const C = require('../lib/combat'), X = require('../lib/extra'), R = require('../lib/rpg'), P = require('../lib/powers');
const box = (icon, title, lines) => '╭━━〔 ' + icon + ' ' + title + ' 〕━━┈⊷\n' + lines.map(l => '┃ ' + l).join('\n') + '\n╰━━━━━━━━━━━━┈⊷';
const isCreator = c => !!(c.isOwner || (c.u && RO.isOwner(c.u)));
const fmt = n => Number(n).toLocaleString('en-US');

// ---- run one power ----
function use(c, p) {
  if (!P.canUse(c.u, p, isCreator(c))) return c.reply(P.denied(p));
  const h = H.of(c.u);
  if (C.fightOf(c.u)) { const r = C.act(c.u, 'power', p); return c.reply(r.text); }
  // out of combat
  h.pcd = h.pcd || {}; const left = (h.pcd[p.id] || 0) - Date.now(); if (left > 0) return c.reply('⏳ ' + p.name + ' is recharging (' + Math.ceil(left / 1000) + 's).');
  if (p.heal || p.shield) { h.pcd[p.id] = Date.now() + 120000; try { c.u.rpg.hp = Math.min(R.stats(c.u).hp, (c.u.rpg.hp || 0) + Math.round(R.stats(c.u).hp * (p.heal || 0.2))); } catch (e) {} db.save(); return c.reply('「' + P.seatOf(p.seat).title.toUpperCase() + '」\n' + p.name + ' washes over ' + c.u.name + '. ' + p.line + '\nHP restored.'); }
  return c.reply('⚔️ *' + p.name + '* needs an enemy. Start a fight (*.fight*, *.survival* or *.pvp @player*) and use it there.');
}
// every power by its own name (skipping names that already belong to another command), plus .power <name>
P.POWERS.forEach(p => { if (p.slug !== 'arise' && !reg.has(p.slug)) reg.add([p.slug], 'POWERS', c => use(c, p), p.name + ' (' + P.seatOf(p.seat).title + ' only)', { usage: p.slug }); });
reg.add(['power', 'usepower'], 'POWERS', c => {
  const q = c.full; if (!q) { const l = P.minePowers(c.u); return c.reply(l.length ? box('👑', 'YOUR POWERS', l.map(p => '.' + (p.slug === 'arise' ? 'arise' : p.slug) + ' — ' + p.name + (p.ult ? ' ★' : ''))) : '🔒 You hold no Monarch or Ruler seat, so you have no powers. See *.powers*.'); }
  const p = P.byName(q); if (!p) return c.reply('❌ No such power. See *.powers*.'); return p.slug === 'arise' ? reg.get('arise').fn(c) : use(c, p);
}, 'Use one of your Monarch/Ruler powers', { usage: 'power <name>' });
reg.add(['powers', 'monarchpowers'], 'POWERS', c => {
  if (!c.full && !MON.seatOf(c.u)) return c.reply(skillBox('monarch') + '\n\n' + skillBox('ruler'));
  const q = c.full ? MON.find(c.full) : null, seats = q ? [q] : (MON.seatOf(c.u) ? [MON.seatOf(c.u)] : MON.SEATS);
  return c.reply(box('👑', q || MON.seatOf(c.u) ? seats[0].title.toUpperCase() + ' POWERS' : 'MONARCH & RULER POWERS', [].concat(...seats.map(s => (seats.length > 1 ? ['— ' + s.title + ' —'] : []).concat(P.POWERS.filter(p => p.seat === s.id).map(p => '• ' + p.name + (p.ult ? ' ★ ult' : '') + (seats.length === 1 ? '  (.' + p.slug + ')' : ''))))).concat(['', 'Each power can only be used by its own Monarch/Ruler.'])));
}, 'List Monarch/Ruler powers', { usage: 'powers [title]' });

// ---- ARISE: Shadow Monarch only ----
reg.add(['arise'], 'POWERS', c => {
  const p = P.POWERS.find(x => x.seat === 'shadow' && x.slug === 'arise'); if (!P.canUse(c.u, p, isCreator(c))) return c.reply('🔒 *Arise* belongs to the *Shadow Monarch* alone. Other hunters use *.extract* once they awaken.');
  const h = H.of(c.u);
  if (C.fightOf(c.u)) return c.reply(C.act(c.u, 'power', Object.assign({}, p, { pct: 0.3, drain: 1, status: 'bleed', line: '"Arise." Shadow soldiers pour from the dark.' })).text);
  const r = X.extract(c.u, true); return c.reply(r.ok ? '「SHADOW MONARCH」\n' + r.msg + '\nArmy: ' + (h.shadows || []).length + ' shadows · ' + fmt(X.armyPower(c.u)) + ' power' : '❌ ' + r.msg);
}, 'Arise (Shadow Monarch only): raise a fallen enemy, or call the army in battle', { usage: 'arise' });

// ---- Daily Quest (the Player's quest) ----
const DQ = ['100 push-ups', '100 sit-ups', '100 squats', 'a 10 km run'];
reg.add(['dailyquest', 'dq'], 'SYSTEM', c => {
  const h = H.of(c.u), today = new Date(Date.now() + 3600000).toISOString().slice(0, 10), y = new Date(Date.now() + 3600000 - 86400000).toISOString().slice(0, 10);
  const dq = h.dq = h.dq || { streak: 0, last: null };
  if ((c.args[0] || '').toLowerCase() !== 'complete') return c.reply(box('📜', 'DAILY QUEST', ['「Getting Ready to Become Strong」', ...DQ.map(x => '⬜ ' + x), '', dq.last === today ? '✅ Already completed today. Streak: ' + dq.streak : 'Do them in real life, then send *.dailyquest complete*', 'Skip a day and the streak breaks (Penalty Zone).']));
  if (dq.last === today) return c.reply('✅ You already completed today\'s quest. Come back tomorrow.');
  dq.streak = dq.last === y ? dq.streak + 1 : 1; dq.last = today; const bonus = Math.min(dq.streak, 30), xp = 60 + bonus * 8, gold = 40 + bonus * 5;
  R.gainXp(c.u, xp); db.money(c.u, gold, 'dailyquest', 'Daily quest'); db.save();
  return c.reply('「QUEST COMPLETE」\n' + DQ.join(', ') + '\n\n✨ +' + xp + ' XP · 🪙 +' + gold + ' Gold\n🔥 Streak: ' + dq.streak + ' day' + (dq.streak > 1 ? 's' : '') + (dq.streak >= 7 ? ' (the System is watching)' : ''));
}, 'The Player\'s daily quest with a streak bonus', { usage: 'dailyquest [complete]' });

// ---- Lore ----
const LORE = {
  jinwoo: ['Sung Jinwoo', 'The weakest E-Rank hunter who became the Shadow Monarch. Leveled alone through the System and raised an army that ended a war between Monarchs and Rulers.'],
  igris: ['Igris', 'The Blood-Red Commander, Jinwoo\'s first elite knight. Absolutely loyal. Kneel.'], beru: ['Beru', 'The Ant King. Once Jinwoo\'s enemy, now his strongest and most devoted shadow.'],
  bellion: ['Bellion', 'The Grand Marshal of the Shadows. Commands the army of the Shadow Monarch.'], tusk: ['Tusk', 'The orc shaman High Orc. A shadow of great power and a fierce spellcaster.'],
  iron: ['Iron', 'A knight shadow who once was a thug, raised to guard Jinwoo\'s side.'], tank: ['Tank', 'The bear shadow that serves as the army\'s mountain.'], kaisel: ['Kaisel', 'The sky dragon shadow, Jinwoo\'s mount and flying ally.'],
  haein: ['Cha Hae-In', 'S-Rank hunter of the Hunters Guild. Sword master who can sense Jinwoo\'s aura.'], goto: ['Goto Ryuji', 'Japan\'s S-Rank and the Hunter Association\'s Japanese guild master.'],
  thomas: ['Thomas Andre', 'The American national-level hunter called Goliath. A giant who tests the strong.'], baruka: ['Baruka', 'The Elf shaman. Healer, shapeshifter and the first Elf shadow of Jinwoo.'],
  antares: ['Antares', 'The Dragon Monarch. Ruler of all dragons and the greatest threat to the humans.'], system: ['The System', 'The Player\'s power. Gives quests, levels, stats and the right to command shadows.'],
};
reg.add(['lore', 'sololeveling', 'sl'], 'SYSTEM', c => {
  const q = P.slug(c.full), k = Object.keys(LORE).find(x => x === q || P.slug(LORE[x][0]).indexOf(q) === 0 && q);
  if (!k) return c.reply(box('📖', 'LORE', ['Use: .lore <name>', Object.keys(LORE).join(' · '), '', 'Monarchs and Rulers: .seat <name>']));
  return c.reply(box('📖', LORE[k][0].toUpperCase(), [LORE[k][1]]));
}, 'Solo Leveling character lore', { usage: 'lore <name>' });

// ---- Army war (bragging rights + a little XP) ----
reg.add(['armywar', 'shadowwar'], 'HUNTER', c => {
  const t = c.target && c.target(); if (!t) return c.reply('Tag a Monarch or Ruler: .armywar @player');
  const o = db.getUser(db.resolve(t)), mine = MON.seatOf(c.u), theirs = MON.seatOf(o), X = require('../lib/extra');
  if (!mine || !theirs) return c.reply('Army warfare is reserved for Monarchs and Rulers. Both commanders must hold a seat.');
  if (o.id === c.u.id) return c.reply('You cannot challenge your own army.');
  const h = H.of(c.u), oh = H.of(o);
  if (Date.now() < (h.warCd || 0)) return c.reply('⏳ Your army is resting (' + Math.ceil((h.warCd - Date.now()) / 60000) + ' min).');
  const unitsA = (h.shadows || []).slice(0,50), unitsB = (oh.shadows || []).slice(0,50);
  if (!unitsA.length || !unitsB.length) return c.reply('Both Monarchs/Rulers need at least one army unit. Recruit with .rally / .arise after clearing a dungeon.');
  h.warCd = Date.now() + 600000;
  const a = X.armyPower(c.u) + H.power(c.u) * 0.5, b = X.armyPower(o) + H.power(o) * 0.5;
  const win = a * (0.85 + Math.random()*0.3) >= b * (0.85 + Math.random()*0.3);
  h.armyWars = (h.armyWars||0)+1;
  if (win) { h.warWins=(h.warWins||0)+1; R.gainXp(c.u, 100); require('../lib/social').checkAch(c.u); }
  else { oh.armyWars=(oh.armyWars||0)+1; }
  db.save();
  return c.reply('「MONARCH WAR」\n\n⚔️ '+mine.title+' · '+unitsA.length+'/50 units · '+fmt(Math.round(a))+' power\n⚔️ '+theirs.title+' · '+unitsB.length+'/50 units · '+fmt(Math.round(b))+' power\n\n'+(win?'🏆 '+c.u.name+' wins the campaign! +100 XP.':'🛡️ '+o.name+' holds the battlefield.')+'\n\nWar record: '+(h.warWins||0)+' victories.', [t]);
}, 'Monarchs and Rulers battle with their armies (maximum 50 units)', { usage: 'armywar @monarch-or-ruler' });

// ---- which copy of the bot answered? (two copies running = two different menus) ----
reg.add(['version', 'host', 'whoami'], 'SYSTEM', c => c.reply(box('🖥️', 'THIS COPY OF THE BOT', ['Version: v17', 'Host: ' + (process.env.RENDER ? 'Render' : process.env.VERCEL ? 'Vercel' : process.env.RAILWAY_ENVIRONMENT ? 'Railway' : 'PC/VPS') + ' (' + require('os').hostname() + ')', 'Uptime: ' + Math.floor(process.uptime() / 60) + ' min', 'If two different answers come back, TWO copies are running. Stop the older one.'])), 'Show which copy of the bot is answering', { usage: 'version' });

// ---------- Monarch skills and Ruler skills, listed apart ----------
const skillBox = kind => box(kind === 'ruler' ? '🜚' : '🜲', kind === 'ruler' ? 'RULER SKILLS' : 'MONARCH SKILLS', [].concat(...MON.SEATS.filter(s => s.kind === kind).map(s => ['▸ *' + s.title + '* (' + s.name + ')'].concat(P.POWERS.filter(p => p.seat === s.id).map(p => '   • ' + p.name + (p.ult ? ' ★' : '') + '  .' + p.slug)))).concat(['', 'Each skill can only be used by its own seat.']));
reg.add(['monarchskills', 'mskills'], 'POWERS', c => c.reply(skillBox('monarch')), 'Skills of the 9 Monarchs');
reg.add(['rulerskills', 'rskills'], 'POWERS', c => c.reply(skillBox('ruler')), 'Skills of the 9 Rulers');
