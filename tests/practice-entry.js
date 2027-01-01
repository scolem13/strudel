// what practice.test.mjs needs, in one file, so that there is one copy of Strudel's core
export * from '../strudel-app/src/abc.js';
export * from '../strudel-app/src/practice.js';
export { note, rand, sequence } from '../strudel-app/node_modules/@strudel/core/index.mjs';
