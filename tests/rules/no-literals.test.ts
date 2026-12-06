import { describe, expect, it } from 'vitest';
import { filesUnder, read } from './walk.ts';

// Colours, sizes and shadows come from the design system's tokens. Generated
// sheets are the only place literal values live.
const GENERATED = ['src/lib/styles/tokens.css', 'src/lib/styles/sk.css'];
const LITERAL = [
	{ name: 'hex colour', re: /#[0-9a-fA-F]{3,8}\b/ },
	{ name: 'rgb or hsl colour', re: /\b(rgba?|hsla?)\(/ },
	// a hairline (1px) is allowed; any other pixel size is a token
	{ name: 'pixel size', re: /(?<![\w.-])(?!1px\b)\d+(\.\d+)?px\b/ }
];

/** The CSS a file carries: a stylesheet whole, a component's <style> blocks and style attributes. */
function cssOf(path: string): string {
	const text = read(path);
	if (path.endsWith('.css')) return text;
	const blocks = [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
	const attrs = [...text.matchAll(/\bstyle="([^"]*)"/g)].map((m) => m[1]);
	return [...blocks, ...attrs].join('\n');
}

describe('no literal design values outside the generated sheets', () => {
	const files = filesUnder('src', (n) => n.endsWith('.svelte') || n.endsWith('.css')).filter(
		(f) => !GENERATED.includes(f)
	);

	it('finds files to check', () => {
		expect(files.length).toBeGreaterThan(0);
	});

	it.each(files)('%s', (file) => {
		const css = cssOf(file).replace(/\/\*[\s\S]*?\*\//g, '');
		const found = LITERAL.filter(({ re }) => re.test(css)).map(({ name }) => name);
		expect(found).toEqual([]);
	});

	it('the checker catches what it should', () => {
		const flags = (css: string) => LITERAL.filter(({ re }) => re.test(css)).map((l) => l.name);
		expect(flags('color: #fff;')).toEqual(['hex colour']);
		expect(flags('background: rgba(0, 0, 0, 0.5);')).toEqual(['rgb or hsl colour']);
		expect(flags('gap: 12px;')).toEqual(['pixel size']);
		expect(flags('border: 1px solid var(--line); width: 100%;')).toEqual([]);
	});
});
