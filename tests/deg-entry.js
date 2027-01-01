// what deg.test.mjs needs, in one file, so that there is one copy of Strudel's core
export { n, irand, rand, run, note, chord } from '../strudel-app/node_modules/@strudel/core/index.mjs';
export { mini } from '../strudel-app/node_modules/@strudel/mini/index.mjs';
export * from '../strudel-app/node_modules/@strudel/tonal/index.mjs';
export * as ours from '../strudel-app/src/deg.js';
