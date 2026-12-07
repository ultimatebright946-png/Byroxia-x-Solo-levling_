'use strict';
// Collectible hunter cards, built from the world of the game: Monarchs and Rulers, dungeon bosses, monsters and weapons.
const crypto = require('crypto');
const db = require('./db'), MON = require('./monarchs'), D = require('./dungeons');
const RARITY = { common: { icon: '⚪', value: 80, w: 550 }, uncommon: { icon: '🟢', value: 180, w: 250 }, rare: { icon: '🔵', value: 400, w: 120 }, epic: { icon: '🟣', value: 1200, w: 55 }, legendary: { icon: '🟡', value: 4000, w: 20 }, mythic: { icon: '🔴', value: 12000, w: 5 } };
const PACK = { price: 1500, size: 3 };
const CARDS = [];
const push = (name, rarity, kind) => CARDS.push({ id: 'C' + String(CARDS.length + 1).padStart(3, '0'), name, rarity, kind });
D.RANKS.forEach((r, i) => { r.mon.forEach(m => push(m, i < 3 ? 'common' : i < 5 ? 'uncommon' : 'rare', r.name + ' monster')); push(r.boss, i < 2 ? 'uncommon' : i < 4 ? 'rare' : i < 6 ? 'epic' : 'legendary', r.name + ' boss'); });
D.WEAPONS.forEach((w, i) => push(w.name, i < 2 ? 'common' : i < 4 ? 'rare' : i < 6 ? 'epic' : 'legendary', 'Weapon'));
MON.SEATS.forEach(s => push(s.title, s.id === 'shadow' || s.id === 'dragon' || s.id === 'light' ? 'mythic' : 'legendary', s.kind === 'ruler' ? 'Ruler' : 'Monarch'));
const BY = {}; CARDS.forEach(c => { BY[c.id] = c; });
const find = q => { q = String(q || '').trim(); if (!q) return null; const l = q.toLowerCase(); return BY[q.toUpperCase()] || CARDS.find(c => c.name.toLowerCase() === l) || CARDS.find(c => c.name.toLowerCase().indexOf(l) > -1) || null; };
const label = c => RARITY[c.rarity].icon + ' ' + c.name + ' [' + c.id + ']';
function random() { const keys = Object.keys(RARITY), tot = keys.reduce((s, k) => s + RARITY[k].w, 0); let x = crypto.randomInt(tot); const k = keys.find(k => (x -= RARITY[k].w) < 0); const pool = CARDS.filter(c => c.rarity === k); return pool[crypto.randomInt(pool.length)]; }
const of = u => u.deck || (u.deck = {});
const give = (u, c, n) => { of(u)[c.id] = (of(u)[c.id] || 0) + (n || 1); };
const owned = u => Object.keys(of(u)).filter(id => BY[id] && of(u)[id] > 0).map(id => ({ card: BY[id], n: of(u)[id] }));
const worth = u => owned(u).reduce((s, x) => s + x.n * RARITY[x.card.rarity].value, 0);
function openPack(u) { if (u.coins < PACK.price) return { ok: false, msg: 'A pack costs ' + PACK.price + ' Yul (you have ' + u.coins + ').' }; db.money(u, -PACK.price, 'cards', 'Card pack'); const got = []; for (let i = 0; i < PACK.size; i++) { const c = random(); give(u, c); got.push(c); } db.save(); return { ok: true, got }; }
function daily(u) { const wait = (u.cardDay || 0) + 86400000 - Date.now(); if (wait > 0) return { ok: false, msg: 'Next free card in ' + Math.ceil(wait / 3600000) + 'h.' }; u.cardDay = Date.now(); const c = random(); give(u, c); db.save(); return { ok: true, card: c }; }
function remove(u, c, n) { const have = of(u)[c.id] || 0; if (have < n) return false; if (have === n) delete of(u)[c.id]; else of(u)[c.id] = have - n; return true; }
function sell(u, q, n) { const c = find(q); if (!c) return { ok: false, msg: 'Unknown card.' }; n = n === 'all' ? (of(u)[c.id] || 0) : Math.floor(Number(n || 1)); if (!(n >= 1) || !remove(u, c, n)) return { ok: false, msg: 'You do not have that many of ' + c.name + '.' }; const gold = n * RARITY[c.rarity].value; db.money(u, gold, 'cardsale', 'Sold card ' + c.name); db.save(); return { ok: true, msg: 'Sold ' + n + 'x ' + c.name + ' for ' + gold + ' Yul.' }; }
function transfer(from, to, q) { const c = find(q); if (!c) return { ok: false, msg: 'Unknown card.' }; if (from.id === to.id) return { ok: false, msg: 'That is you.' }; if (!remove(from, c, 1)) return { ok: false, msg: 'You do not own ' + c.name + '.' }; give(to, c); db.save(); return { ok: true, card: c, msg: 'Gave ' + label(c) + ' to ' + to.name + '.' }; }
// wild cards in groups: random, one claimer, expires
const spawns = new Map(), lastSpawn = new Map(), TTL = 5 * 60000, GAP = 20 * 60000;
function spawn(jid, force, id) { const now = Date.now(); if (!force && (now - (lastSpawn.get(jid) || 0) < GAP || Math.random() > 0.03)) return null; lastSpawn.set(jid, now); const card = (id && BY[id]) || random(), code = crypto.randomBytes(3).toString('hex').toUpperCase(); spawns.set(code, { card, jid, until: now + TTL }); return { code, card, expiresInMs: TTL }; }
function claim(u, code, jid) { code = String(code || '').toUpperCase(); const s = spawns.get(code); if (!s || s.until < Date.now()) { spawns.delete(code); return { ok: false, msg: 'No card with that code (claimed or expired).' }; } if (s.jid !== jid) return { ok: false, msg: 'Claim it in the group where it appeared.' }; spawns.delete(code); give(u, s.card); db.save(); return { ok: true, msg: u.name + ' claimed ' + label(s.card) + '!' }; }
const spawnText = (sp, platform) => '🃏 *A wild card appeared!*\n' + label(sp.card) + ' · ' + sp.card.rarity + '\n\nFirst to send *' + (platform === 'discord' ? '/claim ' : (process.env.PREFIX || '.') + 'claim ') + sp.code + '* keeps it.\n⏳ ' + Math.round(sp.expiresInMs / 60000) + ' minutes.';
module.exports = { RARITY, PACK, CARDS, BY, find, label, random, give, owned, worth, openPack, daily, sell, transfer, spawn, claim, spawnText };
