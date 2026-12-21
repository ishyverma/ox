# Contributing

You need Node 22.13 or later (24 is what `.nvmrc` picks) and pnpm.

```sh
pnpm install
pnpm check && pnpm test
pnpm build && node dist/cli.js demo   # the dashboard on invented data
```

The demo needs no keys, and the tests need no network.

## Where things are

| Folder | What is in it |
| --- | --- |
| `src/` | the daemon, the command line and the dashboard |
| `src/channels/` | one file per chat app, plus GitHub comments |
| `src/memory/` | the database, recall, and grading |
| `site/` | the landing page: plain files, published on every push to `main` |
| `film/` | the launch film, drawn in code |

[ARCHITECTURE.md](ARCHITECTURE.md) explains why it is built this way.

## Changes that are easy to accept

- One thing per pull request, with a test when behaviour changes.
- No new runtime dependency unless there is no reasonable way without it.
- Database changes go in as a new numbered migration. Never edit an old one.
- `site/rig.js` is generated: change `site/rig/build.mjs` and run it.
