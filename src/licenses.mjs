// Licenses: which kind a text is, whether it lets others pass the skill on, and the MIT text for the person's own pack.
import fs from 'node:fs';
import path from 'node:path';

export const isLicense = name => /^(licen[sc]e|copying|unlicense)/i.test(name);
// What must travel with a copy: the license and the notices it asks to keep.
export const isNotice = name => isLicense(name) || /^notice/i.test(name);
export const licensesIn = dir => fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isFile() && isLicense(e.name)).map(e => path.join(dir, e.name)).sort();

// Told by the words of the text itself: a title may be missing, and a name alone gives nobody a right.
// MPL comes before GPL and GPL before the rest, because their texts mention one another.
const KINDS = [
  ['Apache-2.0', /apache license,? version 2\.0/],
  ['MPL-2.0', /mozilla public license,?( version|,? v\.)? ?2\.0/],
  [m => `${m[1] === 'affero ' ? 'A' : m[1] === 'lesser ' ? 'L' : ''}GPL-${m[2]}`, /gnu (affero |lesser )?general public license,? version (\d(?:\.\d)?)/],
  ['BSL-1.0', /boost software license - version 1\.0/],
  ['Unlicense', /free and unencumbered software released into the public domain/],
  ['CC0-1.0', /\bcc0 1\.0\b|creative commons zero/],
  [m => `CC-BY-SA-${m[1]}`, /creative commons (?:.{0,40} )?attribution-share ?alike (\d\.\d)/],
  [m => `CC-BY-${m[1]}`, /creative commons (?:.{0,40} )?attribution (\d\.\d)/],
  ['MIT', /permission is hereby granted, free of charge, to any person obtaining a copy.*without restriction.*shall be included in/],
  ['MIT-0', /permission is hereby granted, free of charge, to any person obtaining a copy.*without restriction/],
  ['ISC', /permission to use, copy, modify,? and(\/or)? distribute this software for any purpose with or without fee is hereby granted, provided/],
  ['0BSD', /permission to use, copy, modify,? and(\/or)? distribute this software for any purpose with or without fee is hereby granted/],
  ['BSD-3-Clause', /redistribution and use in source and binary forms, with or without modification, are permitted.*neither the name/],
  ['BSD-2-Clause', /redistribution and use in source and binary forms, with or without modification, are permitted/],
  ['Zlib', /this software is provided 'as-is', without any express or implied warranty.*altered source versions must be plainly marked/],
];
// These name a free license inside, as a base or as a future one, and still limit who may pass the text on.
const TAKEN_BACK = /commons clause|non-?commercial (use|purposes) only|business source license|elastic license|server side public license/;
const GRANT = /permission is (hereby )?granted|(you|anyone) (may|can|are free to) [^.]{0,60}(copy|share|distribute)|redistribution [^.]{0,60}(permitted|allowed)/;
const flat = text => text.toLowerCase().replace(/[’‘]/g, "'").replace(/[\s*#>]+/g, ' ');

export function kindOf(text) {
  const body = flat(text);
  if (TAKEN_BACK.test(body)) return null;
  for (const [kind, words] of KINDS) {
    const m = body.match(words);
    if (m) return typeof kind === 'string' ? kind : kind(m);
  }
  return null;
}
// known – the kind allows it, refused – every right is kept by the author, unknown – a person has to read it.
// Several files are one answer: a free license beside a text that takes the right back, or that nobody knows, is for a person too.
// doubt: the file to begin with.
export function judge(files) {
  const texts = files.map(f => fs.readFileSync(f, 'utf8'));
  const kinds = texts.map(kindOf);
  if (texts.length && kinds.every(Boolean)) return { state: 'known', kind: kinds[0] };
  if (texts.every(t => /all rights reserved/i.test(t) && !GRANT.test(flat(t)))) return { state: 'refused', kind: null, doubt: files[0] };
  return { state: 'unknown', kind: null, doubt: files[kinds.indexOf(null)] };
}

export const mit = (year, holder) => `MIT License

Copyright (c) ${year} ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;
