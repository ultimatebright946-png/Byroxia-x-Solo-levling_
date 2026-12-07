'use strict';
// Supervisor. `node index.js` always runs through this file:
//   1. puts the WhatsApp login + player database back from Neon if this disk does not have them (so a redeploy never logs you out)
//   2. runs the bot as a child process and starts it again whenever it stops, with a growing pause if it keeps crashing
//   3. keeps a copy of the login and database in Neon while the bot runs, and one last copy on shutdown
try { require('dotenv').config(); } catch (e) { /* optional */ }
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

function dataDir() {                              // same rules as lib/store.js, without loading the database
  const want = process.env.DATA_DIR || '/var/data';
  try { fs.mkdirSync(path.join(want, 'database'), { recursive: true }); fs.accessSync(want, fs.constants.W_OK); return path.resolve(want); }
  catch (e) { if (process.env.DATA_DIR) throw e; const alt = path.resolve('./data'); fs.mkdirSync(path.join(alt, 'database'), { recursive: true }); return alt; }
}
const cloud = require('./lib/cloud').create({ dataDir: dataDir() });
const log = (...a) => console.log('[supervisor]', ...a);
let child = null, stopping = false, fails = 0;

function run() {
  const t0 = Date.now();
  child = spawn(process.execPath, [path.join(__dirname, 'index.js')], { stdio: 'inherit', env: Object.assign({}, process.env, { MALFOY_CHILD: '1' }) });
  child.on('error', e => log('could not start bot process: ' + e.message));
  child.on('exit', (code, sig) => {
    child = null; if (stopping) return;
    fails = Date.now() - t0 > 60000 ? 0 : fails + 1;
    const wait = Math.min(60000, 1000 * Math.pow(2, Math.min(fails, 6)));
    log('bot stopped (' + (sig || 'code ' + code) + '). Starting it again in ' + Math.round(wait / 1000) + 's.');
    setTimeout(() => { if (!stopping) restoreThenRun(); }, wait);
  });
}
async function restoreThenRun() {
  if (stopping) return;
  if (!cloud.enabled) { run(); return; }
  // Fail closed: if Neon is temporarily unavailable during a redeploy, do not start
  // an empty WhatsApp session/database over the top of the remote backup.
  while (!stopping) {
    const result = await cloud.restore();
    if (!result.error) { run(); return; }
    log('waiting for Neon restore before starting WhatsApp; retrying in 15s (' + result.error + ')');
    await new Promise(resolve => setTimeout(resolve, 15000));
  }
}
async function shutdown(sig) {
  if (stopping) return; stopping = true; log(sig + ': stopping the bot, saving a last copy.');
  if (child) {
    const current = child;
    await new Promise(resolve => {
      let settled = false, forceTimer = null, finalTimer = null;
      const finish = () => { if (settled) return; settled = true; clearTimeout(forceTimer); clearTimeout(finalTimer); resolve(); };
      current.once('exit', finish);
      try { current.kill('SIGTERM'); } catch (e) { finish(); }
      // Never leave an orphaned bot process behind if graceful shutdown hangs.
      forceTimer = setTimeout(() => {
        if (current.exitCode == null && current.signalCode == null) {
          log('bot did not stop gracefully; sending SIGKILL.');
          try { current.kill('SIGKILL'); } catch (e) {}
          finalTimer = setTimeout(finish, 2000);
          finalTimer.unref();
        } else finish();
      }, 8000);
      forceTimer.unref();
    });
  }
  try { const result = await cloud.flush(); if (cloud.enabled) log('final cloud sync: ' + JSON.stringify(result)); } catch (e) { log('final cloud sync failed: ' + e.message); }
  process.exit(0);
}
['SIGTERM', 'SIGINT'].forEach(s => process.on(s, () => shutdown(s)));
process.on('uncaughtException', e => log('error: ' + (e && e.stack || e)));
(async () => {
  if (cloud.enabled) {
    log('Neon backup is ON: WhatsApp login + player database will be restored before the bot starts.');
    await restoreThenRun();
    cloud.start((parseInt(process.env.NEON_SYNC_SECONDS, 10) || 5) * 1000);
  } else {
    log('WARNING: Neon backup is OFF. On an ephemeral host, redeploys can erase the WhatsApp login and player data. Set NEON_DATABASE_URL in the service environment.');
    run();
  }
})();
