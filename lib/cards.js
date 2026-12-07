'use strict';
// The old anime card collection was retired. Kept as an inert module so no other file breaks.
const no = () => ({ ok: false, msg: 'Cards were retired.' });
const base = { CFG: {}, RARITIES: [], RMAP: {}, CARDS: [], CMAP: {}, stats: () => ({ unique: 0, total: 0, byRarity: { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0, mythic: 0 } }), leaderboard: () => [], maybeSpawn: () => null, spawn: () => null, inventory: () => [], dex: () => [], offersFor: () => [], _reset: () => {} };
module.exports = new Proxy(base, { get: (t, k) => (k in t ? t[k] : no) });
