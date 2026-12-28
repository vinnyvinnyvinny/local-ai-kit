# Working on the kit

**`compose.yaml` is built from the files in the other folders,** so change those, then run:

```bash
node scripts/build-compose.mjs
```

The tools have repositories of their own. [CONVENTIONS.md](CONVENTIONS.md) has the rules they share.

## Tests

Each uses containers and storage of its own, which it removes afterwards, and ports 19870 to 19879. So run one at a time. GitHub runs them all for every pull request:

| Script | What it checks | Downloads |
|---|---|---|
| `scripts/test-docs.sh` | Runs the commands and code in [the guides](docs/README.md) and [the pages for agents](agents/README.md) | 970 MB of models, and the document reader |
| `scripts/test.sh` | Both ways of using the tools: on their own, and inside an app | 970 MB of models |
| `scripts/test-demo.sh` | The demo | 2.5 GB of models |
| `scripts/test-pdf.sh` | [Reading PDFs and Word files](pdf/README.md) | 375 MB, plus local-search and local-embed |
| `scripts/test-consistency.sh` | That the tools follow [the rules they share](CONVENTIONS.md) | 138 MB of models |
| `scripts/test-upgrade.sh` | That what you stored with the last release is still there in this one | 200 MB of models |
