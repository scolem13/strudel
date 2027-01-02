// SPDX-License-Identifier: AGPL-3.0-or-later
// vimdoc.js: the vim keys, as /vim.html (scripts/vim-page.mjs) and the reference show them. Test part surround runs every row that has a before and an after.
//   keys: as shown · before: ^ stands in front of the letter under the cursor · press: the real keys, when they differ from what is shown (<Esc> <Enter> <C-a> are single keys)
export const PLAY = [
  ['Space Space', 'Plays, or updates what is playing'], ['Space p', 'Plays'], ['Space s', 'Stops'],
  ['Space u', 'Updates what is playing. When nothing plays, it only checks the code'], [':w', 'Plays'], [':q', 'Stops'],
];
export const MOVE = [
  ['jk', 'Leaves insert mode, or a selection. Press the two letters one after the other'], ['vv', 'Selects the whole line. A third v goes back to letters'],
  ['gcc', 'Switches the line off or on, as a comment. 3gcc does three lines'], ['gc', 'Switches the selected lines off or on'],
  ['Space n', 'Opens the suggestions at the cursor and goes on in insert mode'], ['Ctrl+n', 'Opens the suggestions while you type'],
];
export const FOLD = [
  ['Tab', 'On a heading such as // * Drums: folds the section, then shows its headings, then all of it. On code over several lines: folds it'], ['Shift+Tab', 'The whole code'],
  ['zc, zo, za', 'Closes a fold, opens it, or switches it'], ['zM, zR', 'Closes all folds, or opens them'], ['dd, yy, p, gcc, j, k', 'Count a folded section as one line'],
];
export const SURROUND = [
  { keys: 'siw"', what: 'Surrounds a word', before: 'b^d', after: '"bd"' },
  { keys: 's$]', what: 'From the cursor to the end of the line. Any motion works', before: '^bd sd', after: '[bd sd]' },
  { keys: 'ss)', what: 'The whole line', before: '"b^d sd"', after: '("bd sd")' },
  { keys: 's> on a selection', press: 'vees>', what: 'Surrounds the selection. S works too', before: '^bd cp', after: '<bd cp>' },
  { keys: 'ds"', what: 'Takes the pair off', before: '"b^d"', after: 'bd' },
  { keys: 'cs\'"', what: 'Changes the pair', before: "'D^m7'", after: '"Dm7"' },
  { keys: 'ssf fast(', press: 'ssffast(', what: 'Puts the line in a function', before: '"b^d sd"', after: 'fast("bd sd")' },
  { keys: 'dsf', what: 'Takes the function off', before: 's("b^d")', after: '"bd"' },
  { keys: 'csf sound(', press: 'csfsound(', what: 'Gives the function another name', before: 's("b^d")', after: 'sound("bd")' },
];
export const MORE = [
  { keys: 'siw(', what: 'An opening sign leaves a space inside', before: 'b^d', after: '( bd )' },
  { keys: 'ds(', what: 'and takes the spaces off as well', before: '( b^d )', after: 'bd' },
  { keys: 's2w>', what: 'Counts work', before: '^bd cp hh', after: '<bd cp> hh' },
  { keys: 'sa")', what: 'So do things with their signs: the quotes go inside', before: '"b^d"', after: '("bd")' },
  { keys: 'siw" then w and .', press: 'siw"www.', what: 'The dot does it again', before: 'b^d sd', after: '"bd" "sd"' },
  { keys: 's) on whole lines', press: 'Vjs)', what: 'The signs get lines of their own', before: '^a,\nb', after: '(\n  a,\n  b\n)' },
];
export const PLAIN = [
  { keys: 'ci"', press: 'ci"cp<Esc>', what: 'Types something new between the quotes', before: 's("b^d sd")', after: 's("cp")' },
  { keys: 'cl', press: 'clh<Esc>', what: 'Changes one letter. This is what s does in plain Vim', before: '^bd', after: 'hd' },
  { keys: 'Ctrl+a', press: '<C-a>', what: 'Makes the next number in the line one higher. Ctrl+x: one lower', before: '^fast(2)', after: 'fast(3)' },
  { keys: 'ddp', what: 'Moves the line down', before: '^a\nb', after: 'b\na' },
  { keys: 'yyp', what: 'Writes the line again below', before: '^a', after: 'a\na' },
  { keys: '/hh Enter cwcp Esc, then n .', press: '/hh<Enter>cwcp<Esc>n.', what: 'Finds hh and changes it, then goes to the next one and does it again. N goes back', before: '^bd hh sd hh', after: 'bd cp sd cp' },
  { keys: ':%s/hh/cp/g Enter', press: ':%s/hh/cp/g<Enter>', what: 'Changes hh to cp everywhere', before: '^hh bd hh', after: 'cp bd cp' },
];
