# Working on the kit

**`compose.yaml` is built from the files in the other folders,** so change those, then run:

```bash
node scripts/build-compose.mjs
```

The tools have repositories of their own. [CONVENTIONS.md](CONVENTIONS.md) has the rules they share.

## Releases

1. If a tool's version changed, update its version in `agents/README.md`, after checking that its page there is still right, and in the links to its `API.md`. `scripts/test-docs.sh` finds any you miss.
2. Change the version in the `include` lines in the guides: `grep -rn '#v' --include=*.md .` finds them. Do the same in the links to `links.mjs` and `links.py`: `grep -rn '/v[0-9.]*/links/' docs`.
3. Publish a release on GitHub, with a tag such as `v0.14.0`. [A workflow](.github/workflows/release.yml) attaches `compose.yaml` and `env.example`, which is where the install commands get the newest version.

## Tests

Each uses containers and storage of its own, which it removes afterwards, and ports 19870 to 19879. So run one at a time. GitHub runs them all for every pull request:

| Script | What it checks | Downloads |
|---|---|---|
| `scripts/test-docs.sh` | Runs the commands and code in [the guides](docs/README.md) and [the pages for agents](agents/README.md) | 970 MB of models, and the document reader |
| `scripts/test.sh` | Both ways of using the tools: on their own, and inside an app | 970 MB of models |
| `scripts/test-apps.sh` | [Apps' keys](docs/settings.md#keys-for-some-collections), and the helper that makes them | None |
| `scripts/test-demo.sh` | The demo | 2.5 GB of models |
| `scripts/test-pdf.sh` | [Reading PDFs and Word files](pdf/README.md) | 375 MB, plus local-search and local-embed |
| `scripts/test-consistency.sh` | That the tools follow [the rules they share](CONVENTIONS.md) | 138 MB of models |
| `scripts/test-links.mjs` | [The code that finds links](docs/links-from-text.md), in JavaScript and Python. It uses no containers | None |
| `scripts/test-upgrade.sh` | That what you stored with the last release is still there in this one | 200 MB of models |
