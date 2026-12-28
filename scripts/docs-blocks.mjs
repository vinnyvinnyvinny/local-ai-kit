// Takes the code out of a guide for scripts/test-docs.sh: saves named files, and puts the commands
// in commands.sh, using the test's ports, and this copy of the kit instead of the released one, which
// may not exist yet. JSON right after commands is the answer they should get, which check-answer.mjs
// compares with the real one. Usage: node docs-blocks.mjs GUIDE FOLDER
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [guide, folder] = process.argv.slice(2);
const kit = join(import.meta.dirname, '..');
const commands = [];
let answers = 0;
const blocks = readFileSync(guide, 'utf8').matchAll(/(<!-- not run by the test -->\n)?^```(\w+)\n([^]*?)^```$(?:\n\n```json\n([^]*?)^```$)?/gm);
for (const [, skip, language, text, answer] of blocks) {
  if (skip || language === 'text') continue;
  // The ports on this computer, not the ones inside Docker, such as http://local-search:9878.
  const code = text
    .replaceAll(/(?<!\d|local-\w+:)98(?=7\d(?!\d))/g, '198')
    .replaceAll(/https:\/\/github\.com\/vinnyvinnyvinny\/local-ai-kit\.git#v[\d.]+:(\w+)/g, (_, part) => join(kit, part, 'compose.yaml'));
  if (language === 'bash') {
    if (answer) {
      const name = `answer-${++answers}.json`;
      writeFileSync(join(folder, name), answer);
      commands.push(`{\n${code}} >real-${name}\ncat real-${name}\nnode ${join(import.meta.dirname, 'check-answer.mjs')} ${name} real-${name}`);
    } else {
      commands.push(code);
    }
    continue;
  }
  const file = code.match(/^(?:\/\/|#) ([\w.-]+)\n/)?.[1];
  if (!file) throw new Error(`${guide}: a ${language} block doesn't start with its file name`);
  writeFileSync(join(folder, file), code);
}
// The two parts of a guide print one after the other, each starting on a line of its own.
writeFileSync(join(folder, 'commands.sh'), commands.join('\necho\n'));
