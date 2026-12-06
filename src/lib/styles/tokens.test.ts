import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileComponents, compileTokens, type Tokens } from './compile-tokens.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('generated styles', () => {
	it('tokens.css is current with design/tokens.json (run npm run tokens)', () => {
		expect(read('./tokens.css')).toBe(
			compileTokens(JSON.parse(read('../../../design/tokens.json')) as Tokens)
		);
	});

	it('sk.css is current with design/sk.css (run npm run tokens)', () => {
		expect(read('./sk.css')).toBe(compileComponents(read('../../../design/sk.css')));
	});

	it('writes -webkit-backdrop-filter before backdrop-filter, so the build keeps both', () => {
		// The production CSS minifier (Lightning CSS) keeps only the later of the two
		// when the standard one comes first, and Chrome then draws no frosted glass.
		const css = read('./sk.css');
		expect(css).toMatch(/-webkit-backdrop-filter/);
		expect(css).not.toMatch(/(?<!-webkit-)backdrop-filter:[^;]+;\s*-webkit-backdrop-filter/);
	});

	it("keeps room above a panel body's first child, so its focus ring is not cut off", () => {
		// The body scrolls, so a ring drawn above its first child is clipped at a 0 top padding.
		const bodies = read('./sk.css').match(/\.sk-panel__body \{[^}]*padding: [^;]+;/g) ?? [];
		expect(bodies.length).toBeGreaterThan(0);
		for (const rule of bodies) expect(rule).not.toMatch(/padding: 0[ ;]/);
	});

	it('keeps no rule that only dresses the design system previews', () => {
		// a rule whose selector list starts with .sk-stage comes right after a closing brace
		expect(read('./sk.css')).not.toMatch(/\}\s*\.sk-stage/);
		expect(read('./sk.css')).not.toContain('/_blob/');
	});

	it('defines every token the component sheet uses', () => {
		const sheets = (read('./tokens.css') + read('./sk.css')).replace(/\/\*[\s\S]*?\*\//g, '');
		// custom properties a component sets on itself (an avatar's --h) count as defined
		const defined = new Set([...sheets.matchAll(/--([\w-]+)\s*:/g)].map((m) => m[1]));
		const used = new Set([...sheets.matchAll(/var\(--([\w-]+)/g)].map((m) => m[1]));
		expect([...used].filter((name) => !defined.has(name))).toEqual([]);
	});
});

describe('compileComponents', () => {
	it('drops preview rules at any depth and keeps the rest', () => {
		const sheet =
			'.sk-a { x: 1; }\n.sk-stage { y: 2; }\n@container app (min-width: 600px) { .sk-stage--b { z: 3; } .sk-c { w: 4; } }\n';
		const out = compileComponents(sheet);
		expect(out).toContain('.sk-a { x: 1; }');
		expect(out).toContain('.sk-c { w: 4; }');
		expect(out).not.toContain('sk-stage');
	});
});
