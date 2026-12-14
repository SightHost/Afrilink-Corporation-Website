#!/usr/bin/env node
// `npm run demo` (docs/DEMO.md): the client demo on this machine. Builds the
// site (Wrangler runs wrangler.jsonc `build.command`, i.e. `npm run build`,
// before it starts) and runs `wrangler dev --env demo` on a fixed port with
// sample data and the test logins. No Supabase, PayFast, Resend or Cloudflare
// login needed. Ctrl+C stops it.
//
// Usage: node scripts/demo.mjs [--port 8790]

import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const portArg = process.argv.indexOf('--port');
const port = Number(portArg > -1 ? process.argv[portArg + 1] : process.env.DEMO_PORT ?? 8790) || 8790;
const url = `http://localhost:${port}`;

const accounts = [
  ['delegate@demo.afrilink', 'Delegate with tickets (Thandi Mokoena)'],
  ['booker@demo.afrilink', 'Company booker (Pieter van Wyk, Kalahari Platinum Mining)'],
  ['events@demo.afrilink', 'Event team (Naledi Dlamini)'],
  ['finance@demo.afrilink', 'Finance (Ayesha Patel)'],
  ['checkin@demo.afrilink', 'Check-in staff for the 2027 summit (Sipho Ndlovu)'],
  ['admin@demo.afrilink', 'Admin (Kagiso Molefe)'],
];

const banner = [
  '',
  '  Afrilink Conference Portal: client demo (sample data, nothing is live)',
  '',
  `  Site         ${url}/`,
  `  Events       ${url}/events/`,
  `  Sign in      ${url}/account/sign-in`,
  `  My tickets   ${url}/account/`,
  `  Console      ${url}/admin/`,
  `  Check-in     ${url}/checkin/`,
  '',
  '  Test logins (the code is always 123456):',
  ...accounts.map(([email, who]) => `    ${email.padEnd(24)} ${who}`),
  '',
  '  Building the site, then starting Wrangler. Wait for "Ready on".',
  '',
].join('\n');
console.log(banner);

const wrangler = join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const child = spawn(process.execPath, [wrangler, 'dev', '--env', 'demo', '--port', String(port), '--ip', '127.0.0.1', '--show-interactive-dev-session=false'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
});
// Stop Wrangler and its workerd child together. On Windows a plain kill leaves
// workerd running (it would hold the port and lock node_modules), so the
// whole process tree is ended with taskkill.
const stop = (/** @type {NodeJS.Signals} */ sig) => {
  if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill(sig);
};
for (const sig of /** @type {NodeJS.Signals[]} */ (['SIGINT', 'SIGTERM', 'SIGHUP'])) process.on(sig, () => stop(sig));
child.on('exit', (code) => process.exit(code ?? 0));
