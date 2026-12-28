// Takes the code out of a guide for scripts/test-docs.sh: saves named files, and puts the commands
// in commands.sh, using the test's ports, and this copy of the kit instead of the released one, which
// may not exist yet. Usage: node docs-blocks.mjs GUIDE FOLDER
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [guide, folder] = process.argv.slice(2);
const kit = join(import.meta.dirname, '..');
const commands = [];
const blocks = readFileSync(guide, 'utf8').matchAll(/(<!-- not run by the test -->\n)?^```(\w+)\n([^]*?)^```$/gm);
for (const [, skip, language, text] of blocks) {
  if (skip || language === 'text') continue;
  const code = text
    .replaceAll('localhost:98', 'localhost:198')
    .replaceAll(/https:\/\/github\.com\/vinnyvinnyvinny\/local-ai-kit\.git#v[\d.]+:(\w+)/g, (_, part) => join(kit, part, 'compose.yaml'));
  if (language === 'bash') {
    commands.push(code);
    continue;
  }
  const file = code.match(/^(?:\/\/|#) ([\w.-]+)\n/)?.[1];
  if (!file) throw new Error(`${guide}: a ${language} block doesn't start with its file name`);
  writeFileSync(join(folder, file), code);
}
// The two parts of a guide print one after the other, each starting on a line of its own.
writeFileSync(join(folder, 'commands.sh'), commands.join('\necho\n'));
