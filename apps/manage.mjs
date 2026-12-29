// Gives apps keys of their own, by asking questions and changing LOCAL_AI_COLLECTION_KEYS in .env. Nothing is
// saved until the end of each answer, and the rest of .env stays as it is. To use it, next to
// compose.yaml: docker compose run --rm apps
import { randomBytes } from 'node:crypto';
import { chmodSync, chownSync, lstatSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const FOLDER = process.env.KIT_FOLDER ?? '/kit';
const FILE = `${FOLDER}/.env`;
const SETTING = 'LOCAL_AI_COLLECTION_KEYS';
/** What it was called before 0.17. It still works, and gets the new name when this next saves the list. */
const OLD_SETTING = 'LOCAL_AI_APP_KEYS';
const TOOLS = [
  { name: 'local-graph', short: 'graph', prefix: 'GRAPH', url: 'http://local-graph:9875' },
  { name: 'local-search', short: 'search', prefix: 'SEARCH', url: 'http://local-search:9878' },
];
// The same rules as in the tools.
const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;
const COLLECTION = /^(\*|[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\*?)$/;
const GRANT = /^(?:(graph|search)\/)?(\*|[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\*?):(read|write)$/;

/** Something to tell the person, instead of a fault in this code. */
class Problem extends Error {}

// ── .env ─────────────────────────────────────────────────────────────────────

function readFile() {
  try {
    if (lstatSync(FILE).isSymbolicLink()) throw new Problem('.env is a link to another file, so this can\'t change it. Change that file by hand.');
    return readFileSync(FILE, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return '';
    throw err;
  }
}

/** Where a setting is, and its value. A value in quotes can have several lines. */
function find(text, name) {
  const all = [...text.matchAll(new RegExp(`^[ \\t]*(?:export[ \\t]+)?${name}[ \\t]*=[ \\t]*(?:'([^']*)'|"([^"]*)"|([^\\r\\n]*))[^\\r\\n]*`, 'gm'))];
  if (all.length > 1) throw new Problem(`.env has ${name} more than once. Remove all but one, then try again.`);
  if (all.length === 0) return null;
  const [whole, single, double, bare] = all[0];
  if (double !== undefined && /[$\\]/.test(double)) throw new Problem(`${name} in .env has a $ or a \\ between double quotes, which this can't read. Use single quotes instead.`);
  return { start: all[0].index, end: all[0].index + whole.length, value: single ?? double ?? bare.replace(/(^|\s)#.*$/, '').trim() };
}
const valueOf = (text, name) => find(text, name)?.value;

/** The text with a setting changed, or taken out if the value is null. */
function change(text, name, value, old = name) {
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const line = value === null ? '' : `${name}=${value.includes('\n') ? `'${value}'` : value}`.replaceAll('\n', newline);
  const found = find(text, old);
  if (!found) return value === null ? text : text + (text === '' || text.endsWith('\n') ? '' : newline) + line + newline;
  const rest = text.slice(found.end);
  return text.slice(0, found.start) + line + (value === null ? rest.replace(/^\r?\n/, '') : rest);
}

/** Replaces .env in one step, so that it's never half written, and keeps who can read it. */
function save(before, after) {
  if (readFile() !== before) throw new Problem('.env was changed by something else in the meantime, so nothing was saved. Try again.');
  const temporary = `${FILE}.new-${process.pid}`;
  const old = before === '' ? null : statSync(FILE);
  const { uid, gid } = old ?? statSync(FOLDER);
  try {
    writeFileSync(temporary, after, { mode: 0o600, flag: 'wx' });
    if (old) chmodSync(temporary, old.mode & 0o777);
    // Not every computer has owners that can be set from here.
    try { chownSync(temporary, uid, gid); } catch {}
    renameSync(temporary, FILE);
  } finally {
    rmSync(temporary, { force: true });
  }
}

// ── The list of apps ─────────────────────────────────────────────────────────

/** The list, whichever name it has. */
function listIn(text) {
  const [now, before] = [valueOf(text, SETTING), valueOf(text, OLD_SETTING)];
  if (now !== undefined && before !== undefined) throw new Problem(`.env has both ${SETTING} and ${OLD_SETTING}, its old name. Move every line into ${SETTING}, remove the other, then try again.`);
  return { name: before === undefined ? SETTING : OLD_SETTING, value: now ?? before };
}
const changeList = (text, lines) => change(text, SETTING, write(lines), listIn(text).name);

/** Each line, as an app's key, or as it is if it's empty or a comment. */
function parse({ name, value }) {
  return (value ?? '').trim().split(/\r?\n/).filter(Boolean).map((line, i) => {
    const [app, key, ...grants] = line.trim().split(/\s+/);
    if (!app || app.startsWith('#')) return { line: line.trim() };
    if (!NAME.test(app) || !key || GRANT.test(key) || key.includes("'") || grants.length === 0 || !grants.every(grant => GRANT.test(grant))) {
      throw new Problem(`Line ${i + 1} of ${name} in .env isn't right, so nothing was changed. A line is a name, a key, then collections, such as:\n  recipes KEY recipes:write notes:read`);
    }
    return { app, key, grants };
  });
}
const write = lines => (lines.some(({ app }) => app) ? `\n${lines.map(({ line, app, key, grants }) => line ?? [app, key, ...grants].join('  ')).join('\n')}\n` : null);

/** The apps by name, with every line that each has. */
function appsIn(lines) {
  const apps = new Map();
  for (const line of lines) if (line.app) apps.set(line.app, [...(apps.get(line.app) ?? []), line]);
  return apps;
}

const spoken = collection => (collection === '*' ? 'every collection' : collection.endsWith('*') ? `everything starting with ${collection.slice(0, -1)}` : collection);
/** What an app can do in one tool, by collection. If a line says both read and write for one, write counts. */
function accessIn({ short }, grants) {
  const access = { write: [], read: [] };
  for (const grant of grants) {
    const [, only, collection, kind] = GRANT.exec(grant);
    if (!only || only === short) access[kind].push(collection);
  }
  const writes = [...new Set(access.write)];
  return { writes, reads: [...new Set(access.read)].filter(name => !writes.includes(name)) };
}
function describe(grants) {
  const parts = ({ writes, reads }) => [writes.length > 0 && `can read and change ${writes.map(spoken).join(', ')}`, reads.length > 0 && `can only read ${reads.map(spoken).join(', ')}`].filter(Boolean);
  const all = TOOLS.map(tool => parts(accessIn(tool, grants)));
  if (all.every(each => each.join() === all[0].join())) return all[0].join('; ');
  return TOOLS.flatMap(({ name }, i) => (all[i].length > 0 ? all[i].map(part => `${part} in ${name}`) : [`can't use ${name}`])).join('; ');
}

/** The keys that open a tool, by the same rules as compose.yaml. */
function keysOf(text, { prefix }) {
  const own = valueOf(text, `${prefix}_API_KEY`);
  const ownRead = valueOf(text, `${prefix}_READ_API_KEY`);
  const main = own ?? valueOf(text, 'LOCAL_AI_API_KEY') ?? '';
  const turnedOff = main === '' && own !== undefined && !ownRead;
  return { main, read: turnedOff ? '' : ownRead ?? valueOf(text, 'LOCAL_AI_READ_API_KEY') ?? '' };
}

/** Names of collections there are now. Only a help, so it's fine if the tools can't be reached. */
async function known(text, tools) {
  const lists = await Promise.all(tools.map(async tool => {
    try {
      const { main, read } = keysOf(text, tool);
      const key = main || read;
      const response = await fetch(`${tool.url}/collections`, { signal: AbortSignal.timeout(2000), headers: key ? { authorization: `Bearer ${key}` } : {} });
      return response.ok ? (await response.json()).collections.map(({ name }) => name) : [];
    } catch {
      return [];
    }
  }));
  return [...new Set(lists.flat())].sort();
}

// ── Questions ────────────────────────────────────────────────────────────────

const say = (text = '') => console.log(text);
const input = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
class Stopped extends Error {}

async function ask(question) {
  process.stdout.write(`${question} `);
  const { value, done } = await input.next();
  if (done) throw new Stopped();
  return value.trim();
}
async function agree(question) {
  for (;;) {
    const answer = (await ask(`${question} (yes or no)`)).toLowerCase();
    if (['y', 'yes'].includes(answer)) return true;
    if (['n', 'no'].includes(answer)) return false;
    say('Type yes or no.');
  }
}
/** Asks which app. Nothing goes back. */
async function choose(apps) {
  const names = [...apps.keys()];
  if (names.length === 0) return say('No app has a key yet.');
  for (;;) {
    const answer = await ask('Which app? Type its number or name, or press Enter to go back:');
    if (answer === '') return undefined;
    const name = apps.has(answer) ? answer : names[Number(answer) - 1];
    if (name) return name;
    say("There's no such app in the list.");
  }
}
async function askCollections(question) {
  for (;;) {
    const names = (await ask(question)).split(/[\s,]+/).filter(Boolean);
    const wrong = names.find(name => !COLLECTION.test(name));
    if (!wrong) return [...new Set(names)];
    say(`"${wrong}" can't be a collection's name. Names have letters, numbers, dots, dashes and underscores. A * can only go at the end.`);
  }
}
async function askGrants(text) {
  say();
  const same = await agree('Should it have the same access in local-graph and local-search?');
  say('Type names with spaces between them. A collection that doesn\'t exist yet is fine.');
  say('work-* means every collection starting with work-. On its own, * means all of them.');
  for (;;) {
    const grants = [];
    // Both at once, or one after the other.
    for (const tools of same ? [TOOLS] : TOOLS.map(tool => [tool])) {
      const [where, start] = same ? ['', ''] : [` in ${tools[0].name}`, `${tools[0].short}/`];
      const there = await known(text, tools);
      say();
      if (there.length > 0) say(`Collections there are now${where}: ${there.join(', ')}`);
      const writes = await askCollections(`Which can it read, change and delete${where}? Press Enter for none:`);
      const reads = (await askCollections(`Which can it only read${where}? Press Enter for none:`)).filter(name => !writes.includes(name));
      grants.push(...writes.map(name => `${start}${name}:write`), ...reads.map(name => `${start}${name}:read`));
    }
    if (grants.length > 0) return grants;
    say('It needs at least one collection.');
  }
}

const newKey = () => randomBytes(32).toString('hex');
function showKey(app, key) {
  say();
  say(`The key for ${app}:`);
  say();
  say(`  ${key}`);
  say();
  say('Put it in that app\'s settings, and keep it private. It is also in .env.');
}
function saved() {
  say();
  say('Saved. To make it count, run this when you have finished here:');
  say();
  say('  docker compose up -d');
}

// ── What it can do ───────────────────────────────────────────────────────────

async function add(text, lines, apps) {
  let app;
  for (;;) {
    app = await ask('A name for the app, such as recipes. Press Enter to go back:');
    if (app === '') return;
    if (apps.has(app)) say(`${app} is in the list already. Choose another name, or go back and change that one.`);
    else if (NAME.test(app)) break;
    else say('A name can have letters, numbers, dots, dashes and underscores, but no spaces.');
  }
  const grants = await askGrants(text);
  say();
  say(`${app} ${describe(grants)}.`);
  if (!(await agree('Is that right?'))) return say('Nothing was changed.');

  let after = text;
  const open = TOOLS.filter(tool => Object.values(keysOf(text, tool)).every(key => key === ''));
  let main;
  if (apps.size === 0 && open.length > 0) {
    const names = open.map(({ name }) => name).join(' and ');
    say();
    say(`Until now, ${names} needed no key. Once an app has one, every request needs a key.`);
    say('Anything that uses them without a key will stop working until you give it one.');
    say('You also need a main key, to open their pages and every collection yourself.');
    if (!(await agree('Make a main key, and go on?'))) return say('Nothing was changed.');
    main = newKey();
    for (const { prefix } of open) after = change(after, `${prefix}_API_KEY`, main);
  }
  const key = newKey();
  save(text, changeList(after, [...lines, { app, key, grants }]));
  if (main) {
    say();
    say('Your main key. It opens every collection, so don\'t give it to an app that you want to limit:');
    say();
    say(`  ${main}`);
  }
  showKey(app, key);
  if (valueOf(text, 'LOCAL_AI_API_KEY') || valueOf(text, 'LOCAL_AI_READ_API_KEY')) say('If the app has another key from .env now, take that one out, as it opens every collection.');
  saved();
}

async function edit(text, lines, apps) {
  const app = await choose(apps);
  if (!app) return;
  say(`Now, ${app} ${describe(apps.get(app)[0].grants)}. What you type replaces that.`);
  const grants = await askGrants(text);
  say();
  say(`${app} ${describe(grants)}.`);
  if (!(await agree('Is that right?'))) return say('Nothing was changed.');
  save(text, changeList(text, lines.map(line => (line.app === app ? { ...line, grants } : line))));
  say('Its key stays the same.');
  saved();
}

async function replaceKey(text, lines, apps) {
  const app = await choose(apps);
  if (!app) return;
  const mine = apps.get(app);
  if (mine.length > 1) {
    say(`${app} has ${mine.length} keys. The newest one is the last that was made here.`);
    if (!(await agree('Does the app use the newest one now? Then the others can go'))) return say('Nothing was changed.');
    save(text, changeList(text, lines.filter(line => line.app !== app || line === mine.at(-1))));
    say('Only the newest key is left.');
    return saved();
  }
  const keep = await agree('Should the old key work until the app has the new one? Say no if someone else may have it');
  const key = newKey();
  const fresh = { ...mine[0], key };
  save(text, changeList(text, keep ? [...lines, fresh] : lines.map(line => (line === mine[0] ? fresh : line))));
  showKey(app, key);
  if (keep) say(`When the app uses it, choose "new key" for ${app} again, to remove the old one.`);
  saved();
}

async function remove(text, lines, apps) {
  const app = await choose(apps);
  if (!app) return;
  const left = lines.filter(line => line.app !== app);
  const after = changeList(text, left);
  const opened = apps.size > 1 ? [] : TOOLS.filter(tool => Object.values(keysOf(text, tool)).every(key => key === '')).map(({ name }) => name);
  if (opened.length > 0) say(`Careful: this is the last app, and there is no other key. ${opened.join(' and ')} will then need no key, so anyone who can connect can read and change everything.`);
  if (!(await agree(`Remove ${app}? Its key stops working. What it stored stays.`))) return say('Nothing was changed.');
  save(text, after);
  say(`${app} was removed.`);
  saved();
}

const ACTIONS = { 1: add, 2: edit, 3: replaceKey, 4: remove };

async function menu() {
  const text = readFile();
  const lines = parse(listIn(text));
  const apps = appsIn(lines);
  say();
  if (apps.size === 0) say('No app has a key of its own yet.');
  else {
    say('Apps with a key of their own, in local-graph and local-search:');
    [...apps].forEach(([app, all], i) => say(`  ${i + 1}. ${app} ${describe(all[0].grants)}${all.length > 1 ? ` (${all.length} keys)` : ''}`));
  }
  for (const { name, prefix } of TOOLS) {
    const own = [`${prefix}_COLLECTION_KEYS`, `${prefix}_APP_KEYS`].find(each => valueOf(text, each) !== undefined);
    if (own && valueOf(text, own) === '') say(`${name} ignores this list, because of ${own}= in .env.`);
    else if (own) say(`${name} also has a list of its own, ${own}, which can only be changed by hand.`);
  }
  say();
  say('  1  Add an app');
  say('  2  Change what an app can use');
  say('  3  Give an app a new key');
  say('  4  Remove an app');
  say('  5  Finish');
  const answer = await ask('Type a number:');
  if (answer === '5') return false;
  if (!ACTIONS[answer]) say('Type a number from 1 to 5.');
  else await ACTIONS[answer](text, lines, apps);
  return true;
}

try {
  while (await menu());
} catch (err) {
  if (err instanceof Stopped) say('\nStopped. Anything that wasn\'t saved yet was left out.');
  else {
    // Never the whole error, as it could have part of .env in it.
    console.error(err instanceof Problem ? `\n${err.message}` : `\nThis didn't work: ${err.code ?? err.name}. Nothing more was changed.`);
    process.exitCode = 1;
  }
}
process.stdin.destroy();
