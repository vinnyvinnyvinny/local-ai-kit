// Builds compose.yaml, the one file that runs the whole kit, from the files in the other folders.
// Run it after changing any of them. Usage: node scripts/build-compose.mjs [--check]
// --check only says whether compose.yaml is up to date.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const kit = join(import.meta.dirname, '..');
const read = (path) => readFileSync(join(kit, path), 'utf8');
const indent = (text, by) => text.replace(/^(?=.)/gm, ' '.repeat(by));

/** The lines under a top-level key, such as "services", up to the next one. */
function section(path, key) {
  const found = read(path).match(new RegExp(`^${key}:\\n((?:(?: .*)?\\n)+)`, 'm'));
  if (!found) throw new Error(`${path} has no ${key}`);
  return found[1].trimEnd();
}

function swap(text, from, to) {
  if (text.split(from).length !== 2) throw new Error(`Expected this once:\n${from}`);
  return text.replace(from, () => to);
}

const about = (path) => read(path).match(/^(?:#.*\n)+/)[0].split('\n').slice(0, 2).join('\n');
const services = [];
const volumes = [];
for (const [folder, port] of [['embed', 9877], ['graph', 9875], ['search', 9878], ['speak', 9879], ['transcribe', 9876]]) {
  const path = `${folder}/compose.yaml`;
  const ports = `    ports:\n      - "\${LOCAL_AI_BIND_ADDRESS:-127.0.0.1}:\${${folder.toUpperCase()}_PORT:-${port}}:${port}"`;
  // Only this file opens ports, so only here can a tool be told whether other devices can connect.
  const service = swap(section(path, 'services'), '    environment:\n', `    environment:
      # With another address and no key, the tool doesn't start.
      - BIND_ADDRESS=\${LOCAL_AI_BIND_ADDRESS:-127.0.0.1}\n`);
  services.push(`${indent(about(path), 2)}\n${service}\n${ports}`);
  volumes.push(section(path, 'volumes'));
}

// The document reader and the demo are only started if asked for, so each part of them gets a profile.
const onlyIfAsked = (text, profile) => text.replace(/^(  [\w-]+:)$/gm, `$1\n    profiles: [${profile}]`);
services.push(`  # The document reader: Xberg, which turns PDFs and Word files into text. It's made by others, so it's
  # only downloaded and started with COMPOSE_PROFILES=documents.
  # https://github.com/xberg-io/xberg
${onlyIfAsked(section('pdf/compose.yaml', 'services'), 'documents')}`);
volumes.push(section('pdf/compose.yaml', 'volumes'));

// Its page. The files it needs are at the end of compose.yaml.
let page = swap(section('pdf/page/compose.yaml', 'services'), '  page:\n', '  xberg-page:\n');
page = swap(page, '    volumes:\n      - ./:/page:ro\n      - ../xberg.mjs:/xberg.mjs:ro\n', `    configs:
      - { source: xberg-page-server, target: /page/server.mjs }
      - { source: xberg-page-html, target: /page/page.html }
      - { source: xberg-code, target: /xberg.mjs }
`);
services.push(`  # Its page, which also passes on requests from apps outside Docker.\n${onlyIfAsked(page, 'documents')}`);

// The language model, which the demo also starts.
services.push(`  # A sample language model, to write answers. It's made by others, so it's only downloaded and started with
  # docker compose up -d llm, COMPOSE_PROFILES=llm, or the demo.
${onlyIfAsked(`${section('llm/compose.yaml', 'services')}\n    ports:\n      - "\${LOCAL_AI_BIND_ADDRESS:-127.0.0.1}:\${LLM_PORT:-9874}:8080"`, 'demo, llm')}`);
volumes.push(section('llm/compose.yaml', 'volumes'));

// The demo, which uses the tools above.
const demo = swap(section('demo/compose.yaml', 'services'), '    volumes:\n      - ./:/demo:ro\n', `    configs:
      - { source: demo-server, target: /demo/server.mjs }
      - { source: demo-html, target: /demo/page.html }
      - { source: demo-sample, target: /demo/sample.json }
`);
services.push(`  # The demo: a page that uses all five tools to answer a spoken question. It's only downloaded and
  # started with docker compose up -d demo, or COMPOSE_PROFILES=demo.
${onlyIfAsked(demo, 'demo')}`);

// The helper that changes .env. "docker compose run" starts it, whatever the profile.
const apps = swap(section('apps/compose.yaml', 'services'), '      - ./manage.mjs:/apps/manage.mjs:ro\n', '').replace(/$/, `
    configs:
      - { source: apps-code, target: /apps/manage.mjs }`);
services.push(`  # A helper that gives apps keys of their own, by changing .env: docker compose run --rm apps\n${onlyIfAsked(apps, 'apps')}`);

// Compose would replace anything after a single $.
const config = (name, path) => `  ${name}:\n    content: |\n${indent(read(path).trimEnd().replaceAll('$', '$$$$'), 6)}`;

const built = `# local-ai-kit: the local building blocks for AI apps, in one file. To start it:
#   docker compose up -d
# To start the demo too, then open http://localhost:9870:
#   docker compose up -d demo
# To start a sample language model for your own apps too:
#   docker compose up -d llm
# To give an app a key that only opens some collections:
#   docker compose run --rm apps
# To change a setting, or turn something off, put it in a file called .env next to this one:
#   https://github.com/vinnyvinnyvinny/local-ai-kit/blob/main/.env.example
# Guides: https://github.com/vinnyvinnyvinny/local-ai-kit/blob/main/docs/README.md
#
# Built by scripts/build-compose.mjs from the files in the other folders, so change those instead.
name: local-ai-kit

services:
${services.join('\n\n')}

volumes:
${volumes.join('\n')}

networks:
  # A fixed name, so containers from other projects can join.
  default:
    name: \${LOCAL_AI_NETWORK:-local-ai-kit}
  # Xberg has a network of its own, with no way out to the internet.
  xberg:
    name: \${LOCAL_AI_NETWORK:-local-ai-kit}-xberg
    internal: true

# The code of the document reader's page, the helper for apps' keys, and the demo. There are no settings below here.
configs:
${[config('xberg-page-server', 'pdf/page/server.mjs'), config('xberg-page-html', 'pdf/page/page.html'), config('xberg-code', 'pdf/xberg.mjs'), config('apps-code', 'apps/manage.mjs'), config('demo-server', 'demo/server.mjs'), config('demo-html', 'demo/page.html'), config('demo-sample', 'demo/sample.json')].join('\n')}
`;

if (!process.argv.includes('--check')) {
  writeFileSync(join(kit, 'compose.yaml'), built);
} else if (read('compose.yaml') !== built) {
  console.error('compose.yaml is out of date. Run: node scripts/build-compose.mjs');
  process.exit(1);
}
