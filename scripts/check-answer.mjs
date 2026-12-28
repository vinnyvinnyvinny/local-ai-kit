// Checks that an answer shown in a guide is like the real one: the same fields, and the same values
// except for numbers, which vary a little. A list in the guide can leave some items out.
// Usage: node check-answer.mjs GUIDE_ANSWER REAL_ANSWER
import { readFileSync } from 'node:fs';

const [shown, real] = process.argv.slice(2).map((path) => JSON.parse(readFileSync(path, 'utf8')));

/** Where the two first differ, or nothing. */
function difference(a, b, path) {
  if (typeof a === 'number' && typeof b === 'number') return;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (!a.length && b.length) return `${path} is shown empty, but isn't`;
    for (const [i, item] of a.entries()) {
      const found = b.map((other) => difference(item, other, `${path}[${i}]`));
      if (found.every(Boolean)) return found[0] ?? `${path} is empty, but isn't shown so`;
    }
    return;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const keys = (value) => Object.keys(value).sort().join(', ');
    if (keys(a) !== keys(b)) return `${path} is shown with ${keys(a)}, but has ${keys(b)}`;
    for (const key of Object.keys(a)) {
      const found = difference(a[key], b[key], `${path}.${key}`);
      if (found) return found;
    }
    return;
  }
  if (a !== b) return `${path} is shown as ${JSON.stringify(a)}, but is ${JSON.stringify(b)}`;
}

const found = difference(shown, real, 'the answer');
if (found) {
  console.error(`Not what the guide shows: ${found}`);
  process.exit(1);
}
