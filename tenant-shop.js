// tenant-shop.js  --  customer shop per pharmacy (FRONTEND, one file: src/api.ts)
// Run from the Pharmacy-Store folder:  node tenant-shop.js
// Database change: NO.  Backend change: NO (the backend already understands the X-Shop header).
//
// After this, a pharmacy's customer shop is   https://YOUR-FRONTEND.vercel.app/?shop=<slug>
//  * the slug is remembered for the browser tab, so the shop keeps working while the customer clicks around
//  * with no ?shop= the shop is exactly what you have today (pharmacy #1, slug "main")
// Atomic: if an anchor is not found nothing is written. Backup: _update_backup/<timestamp>/.

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const FILE = path.join(ROOT, 'vip-pharmacy-frontend', 'src', 'api.ts');

const fail = (m) => { console.error('\nERROR: ' + m + '\nNothing was changed.'); process.exit(1); };
if (!fs.existsSync(FILE)) fail('Could not find ' + FILE + '. Run this script inside the Pharmacy-Store folder.');

const raw = fs.readFileSync(FILE, 'utf8');
const crlf = raw.includes('\r\n');
let text = raw.replace(/\r\n/g, '\n');

const SET_TOKEN = "export const setToken = (t: string | null) => (t ? localStorage.setItem('vip_token', t) : localStorage.removeItem('vip_token'));";
const SHOP_FN = [
  '// Which pharmacy\'s customer shop is this? ?shop=<slug> in the link (remembered for this browser tab).',
  'export const shopHeader = (): Record<string, string> => {',
  '  try {',
  "    const q = new URLSearchParams(location.search).get('shop');",
  "    if (q && /^[a-z0-9-]{1,60}$/i.test(q)) sessionStorage.setItem('vip_shop', q.toLowerCase());",
  "    const s = sessionStorage.getItem('vip_shop');",
  "    return s ? { 'X-Shop': s } : {};",
  '  } catch { return {}; }',
  '};',
  SET_TOKEN,
].join('\n');

const EDITS = [
  { find: SET_TOKEN, repl: SHOP_FN },
  { find: "...(token ? { Authorization: 'Bearer ' + token } : {}), ...branchHeader() },",
    repl: "...(token ? { Authorization: 'Bearer ' + token } : {}), ...branchHeader(), ...shopHeader() }," },
];

let applied = 0, skipped = 0;
for (const e of EDITS) {
  if (text.includes(e.repl)) { skipped++; continue; }
  const count = text.split(e.find).length - 1;
  if (count !== 1) fail('In src/api.ts I expected to find this exactly once, but found it ' + count + ' time(s):\n  ' + e.find.slice(0, 90) + '\nPlease send me this file.');
  text = text.replace(e.find, () => e.repl);
  applied++;
}
if (!applied) { console.log('Already installed. Nothing to do.'); process.exit(0); }

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const dest = path.join(ROOT, '_update_backup', stamp, 'src', 'api.ts');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.copyFileSync(FILE, dest);
fs.writeFileSync(FILE, crlf ? text.replace(/\n/g, '\r\n') : text);

console.log('\nDONE. ' + applied + ' change(s) applied, ' + skipped + ' already present.');
console.log('File changed: vip-pharmacy-frontend/src/api.ts');
console.log('Backup: _update_backup/' + stamp + '/src/api.ts');
console.log('\nDatabase change: NO.\n');
