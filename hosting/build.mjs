/** Builds everything that goes on the web address into hosting/dist: the app, and its search service. */
import { execSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: 'inherit' });

run('npx vite build', root);
run('npx vite build --config hosting/server.config.ts', root);
for (const d of ['public', 'dist']) rmSync(resolve(here, d), { recursive: true, force: true });
cpSync(resolve(root, 'dist'), resolve(here, 'public'), { recursive: true });

// Expo Hosting doesn't open index.html for the bare address, nor read _headers: app/index+api.ts sends both.
const headers = {};
for (const line of readFileSync(resolve(root, 'dist/_headers'), 'utf8').split(/\r?\n/)) {
  if (line.startsWith('/sw.js')) break;
  const m = /^ {2}([\w-]+): (.+)$/.exec(line);
  if (m) headers[m[1]] = m[2];
}
if (!headers['Content-Security-Policy']) throw new Error('No security headers found in public/_headers');
const html = readFileSync(resolve(root, 'dist/index.html'), 'utf8');
writeFileSync(resolve(here, 'server/page.js'), `export const html = ${JSON.stringify(html)};\nexport const headers = ${JSON.stringify(headers)};\n`);

run('npx expo export --platform web', here);

// Nothing secret or personal may go out: look at every file that will.
const files = readdirSync(resolve(here, 'dist'), { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
const envFile = resolve(root, '.env');
const secrets = (existsSync(envFile) ? readFileSync(envFile, 'utf8') : '')
  .split(/\r?\n/)
  .map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l))
  .filter((m) => m && !/^(VITE_|NEXT_PUBLIC_|GEMMA_MODEL)/.test(m[1]))
  .map((m) => [m[1], m[2].trim().replace(/^["']|["']$/g, '')])
  .filter(([, v]) => v.length >= 8);
const problems = [];
for (const f of files) {
  if (f.name === 'my-books.json' || f.name.startsWith('.env')) problems.push(`${f.name} must not be published`);
  const text = readFileSync(resolve(f.parentPath, f.name), 'latin1');
  for (const [name, value] of secrets) if (text.includes(value)) problems.push(`${name} is inside ${f.name}`);
}
if (problems.length) {
  rmSync(resolve(here, 'dist'), { recursive: true, force: true });
  console.error(`Stopped, nothing to publish:\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(`Ready in hosting/dist: ${files.length} files, checked against ${secrets.length} keys.`);
