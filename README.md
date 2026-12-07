# THE ARCHITECT: Solo Leveling hunter bot (WhatsApp)

Phase 1 of the Solo Leveling transformation (27.0.0).

Included: 18 races, 16 classes (64 skills across shadow, fire, ice, lightning, wind, earth, water, holy, blood, time, void, dragon, beast, blade, archery, martial and more), random race/rank/class/mana for every player, rank by level (E3, D17, C30, B50, A70, S145, vessel 170), interactive combat (.fight .survival .pvp and punch/kick/slash/parry/dodge/jump/block/counter/charge/skill/ultimate/retreat/finish), the Architect voice (answers when called, replies in DMs, reacts to chatter and starts conversations on its own, never floods), .edit with progress animation, registration of every group member when the bot joins a group.

Not built yet (next phases): the 18 Monarchs and vessels, Hunter Association by country, dungeon marketplace, W.A.T. event, music rewrite, guild wars, Solo Leveling website theme.

Run: copy .env.example to .env, set OWNER_NUMBER, `npm install`, `npm start`. Deploy notes: DEPLOY.md / ORACLE.md.

## Update: casino, cards, guilds, loans, Queen
- Official gamble group: set `GAMBLE_GC` (or `GMBLE_GC`) to its invite link, or the id shown by `.gcid`. Gambling and duel bets work only there; empty = closed.
- `.menu gambling`, `.menu cards`, `.menu guilds`, `.loan`, `.repay`, `.debt`, `.sellweapon`
- `.setwelcome <text>` with `{user}` `{group}` `{count}`
- `.setqueen @player`, `.throne`, `.hierarchy`, `.monarchskills`, `.rulerskills`
- Set `PUBLIC_URL` so the menu and profile show your website address.
