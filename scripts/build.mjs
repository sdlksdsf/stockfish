import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
await mkdir('dist', {recursive: true});
await mkdir('vendor', {recursive: true});
for (const entry of ['content', 'panel']) {
  await build({entryPoints: [`src/${entry}.js`], bundle: true, format: 'iife', target: 'chrome109', outfile: `dist/${entry}.js`});
}
await copyFile('node_modules/stockfish/src/stockfish.asm.js', 'vendor/stockfish.asm.js');
await copyFile('node_modules/stockfish/Copying.txt', 'vendor/stockfish-license.txt');
await copyFile('node_modules/chess.js/LICENSE', 'vendor/chess-js-license.txt');
