// npm run tokens: compiles design/ (copied from the design system) into src/lib/styles/.
import { readFileSync, writeFileSync } from 'node:fs';
import { compileComponents, compileTokens, type Tokens } from '../src/lib/styles/compile-tokens.ts';

const root = new URL('..', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

writeFileSync(
	new URL('src/lib/styles/tokens.css', root),
	compileTokens(JSON.parse(read('design/tokens.json')) as Tokens)
);
writeFileSync(new URL('src/lib/styles/sk.css', root), compileComponents(read('design/sk.css')));
