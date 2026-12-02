// Post-export fix: expo web export places icon fonts under
// dist/assets/node_modules/... which Cloudflare's `wrangler pages deploy`
// filters out (node_modules paths are ignored), so font requests 404 into
// the HTML fallback and every vector icon renders as tofu. Rename the
// directory to assets/vendor/ and rewrite the references in the built
// JS/HTML bundles before `wrangler pages deploy`.
import { existsSync, readdirSync, statSync, readFileSync, writeFileSync, cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'dist';
const from = join(dist, 'assets', 'node_modules');
const to = join(dist, 'assets', 'vendor');

if (!existsSync(from)) {
  console.log('fix-web-font-paths: no assets/node_modules in dist — nothing to do');
  process.exit(0);
}
cpSync(from, to, { recursive: true });
rmSync(from, { recursive: true, force: true });

const EXTENSIONS = new Set(['.html', '.js', '.css', '.map']);
const OLD = 'assets/node_modules/';
const NEW = 'assets/vendor/';
let files = 0, hits = 0;

(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (EXTENSIONS.has(name.slice(name.lastIndexOf('.')))) {
      const text = readFileSync(p, 'utf8');
      if (text.includes(OLD)) {
        writeFileSync(p, text.split(OLD).join(NEW));
        hits++;
      }
      files++;
    }
  }
})(dist);

console.log(`fix-web-font-paths: scanned ${files} files, rewrote ${hits}`);
