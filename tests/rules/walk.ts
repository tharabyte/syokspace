import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

export const ROOT = new URL('../..', import.meta.url).pathname;

/** Every file under `dir` (relative to the repo root) whose name passes `keep`. */
export function filesUnder(dir: string, keep: (name: string) => boolean): string[] {
	const out: string[] = [];
	const walk = (abs: string) => {
		for (const name of readdirSync(abs)) {
			const path = join(abs, name);
			if (statSync(path).isDirectory()) walk(path);
			else if (keep(name)) out.push(relative(ROOT, path));
		}
	};
	walk(join(ROOT, dir));
	return out;
}

export const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');
