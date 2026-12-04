// One-command database update for ANY PostgreSQL (Neon live database or your laptop).
// It compares the database with prisma/schema.prisma, writes the missing changes as a migration folder, checks nothing is dropped, and applies it.
//
// Usage (Windows Command Prompt, inside the vip-pharmacy-backend folder):
//   node scripts/neon-migrate.js "postgresql://USER:PASSWORD@HOST/DB?sslmode=require" my_change_name
// For Neon use the DIRECT connection string (pooling OFF), branch "production".
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

let url = process.argv[2];
const name = (process.argv[3] || 'update').replace(/[^a-zA-Z0-9_]/g, '_');
if (!url || !/^postgres(ql)?:\/\//.test(url)) {
  console.log('Usage: node scripts/neon-migrate.js "<postgresql connection string>" <name>');
  process.exit(1);
}
url = url.replace(/[&?]channel_binding=require/, (m) => (m.startsWith('?') ? '?' : '')).replace(/\?$/, '');
const host = (url.match(/@([^/:?]+)/) || [])[1] || '?';
console.log('Database host: ' + host + (/neon\.tech/.test(host) ? '  (Neon)' : /localhost|127\.0\.0\.1/.test(host) ? '  (this computer)' : ''));

const env = { ...process.env, DATABASE_URL: url };
const run = (args, opts = {}) => spawnSync('npx', args, { env, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });

console.log('1/3 Comparing the database with the schema...');
const diff = run(['prisma', 'migrate', 'diff', '--from-url', JSON.stringify(url), '--to-schema-datamodel', 'prisma/schema.prisma', '--script']);
if (diff.status !== 0) { console.log(diff.stderr || diff.stdout); console.log('Could not compare. Is the connection string correct and the database running?'); process.exit(1); }
const sql = (diff.stdout || '').trim();
if (!sql || /^-- This is an empty migration\.?$/m.test(sql)) { console.log('Nothing to change: the database already matches the schema.'); }
else {
  if (/\bDROP\b/i.test(sql)) {
    console.log('STOPPED: the changes contain DROP (they would delete something). Nothing was applied.');
    console.log(sql.split('\n').filter((l) => /DROP/i.test(l)).join('\n'));
    console.log('Send these lines to your developer before continuing.');
    process.exit(2);
  }
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const dir = path.join('prisma', 'migrations', stamp + '_' + name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'migration.sql'), sql + '\n');
  console.log('2/3 Created ' + dir + ' with ' + (sql.match(/CREATE TABLE/g) || []).length + ' new table(s) and ' + (sql.match(/ADD COLUMN/g) || []).length + ' new column(s). Nothing is deleted.');
}
console.log('3/3 Applying migrations...');
const dep = run(['prisma', 'migrate', 'deploy'], { stdio: 'inherit', encoding: undefined });
if (dep.status !== 0) { console.log('\nThe update failed. Copy the error text above (hide the password) and send it to your developer.'); process.exit(dep.status || 1); }
console.log('\nDONE. Remember to commit and push the new folder inside prisma/migrations.');
