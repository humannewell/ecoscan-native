// Watches the deathOS Metro dev server; pm2-restarts it if Metro hangs.
// Runs under pm2 as "deathos-watchdog" alongside "deathos-metro".
import { execSync } from 'node:child_process';
import { get } from 'node:http';

const METRO_URL = process.env.WATCHDOG_URL ?? 'http://localhost:8082/status';
const TARGET = process.env.WATCHDOG_TARGET ?? 'deathos-metro';
// Override for systemd deployments: WATCHDOG_RESTART_CMD="systemctl --user restart deathos-metro"
const RESTART_CMD = process.env.WATCHDOG_RESTART_CMD ?? `pm2 restart ${TARGET}`;
const INTERVAL_MS = Number(process.env.WATCHDOG_INTERVAL_MS ?? 60_000);

function check() {
  return new Promise((resolve) => {
    const req = get(METRO_URL, { timeout: 10_000 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
  });
}

function pm2Restart() {
  try {
    execSync(RESTART_CMD, { stdio: 'pipe' });
    console.log(`[watchdog] ${new Date().toISOString()} restarted ${TARGET}`);
  } catch (e) {
    console.error(`[watchdog] restart failed: ${e.message}`);
  }
}

console.log(`[watchdog] watching ${METRO_URL} every ${INTERVAL_MS / 1000}s`);
setInterval(async () => {
  const ok = await check();
  if (!ok) {
    console.warn(`[watchdog] ${new Date().toISOString()} metro unhealthy — restarting`);
    pm2Restart();
  }
}, INTERVAL_MS);
