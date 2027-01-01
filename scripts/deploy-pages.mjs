/**
 * Publishes the browser version to the gh-pages branch from this computer, without GitHub Actions.
 * Run the tests first: this script does not. Usage: cd web && npm run deploy
 */
import { execFileSync, execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), web = join(root, 'web'), dist = join(web, 'dist-pages');
const index = resolve(root, '.git/pages-index');
const git = (...args) => execFileSync('git', ['--git-dir', join(root, '.git'), '--work-tree', dist, '-c', 'core.autocrlf=false', ...args], { cwd: dist, env: { ...process.env, GIT_INDEX_FILE: index }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();

const env = { ...process.env, JOYCAM_BASE: process.env.JOYCAM_BASE ?? '/joycam/' };
execSync('npm run backend:bundle && npx tsc --noEmit && npx vite build --outDir dist-pages --emptyOutDir && node ../scripts/prerender-routes.mjs dist-pages', { cwd: web, env, stdio: 'inherit' });

rmSync(index, { force: true });
git('add', '-A', '-f', '.');
const source = git('rev-parse', '--short', 'HEAD');
let parent = [];
try { git('fetch', 'origin', 'gh-pages'); parent = ['-p', git('rev-parse', 'FETCH_HEAD')]; } catch { console.log('No gh-pages branch yet: creating it.'); }
const commit = git('commit-tree', git('write-tree'), ...parent, '-m', `Publish ${source}`);
git('push', 'origin', `${commit}:refs/heads/gh-pages`);
rmSync(index, { force: true });
console.log(`Published ${source} as ${commit.slice(0, 7)}.`);
