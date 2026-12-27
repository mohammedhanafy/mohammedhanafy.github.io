# Mohamed Hanafy: portfolio

A static Astro site. A visitor follows one database write through a Raft cluster and a storage engine, and can break both.

```bash
npm install
npm run dev      # local site
npm test         # engine tests, including randomised crashes and network splits
npm run build    # type check, then output to dist/
```

- `src/data/site.ts`: all work history, projects and links. Edit this first.
- `src/pages/index.astro`: page structure and section copy.
- `src/lib/raft.ts`, `src/lib/storage.ts`: the two engines. No framework code.
- `src/components/`: the labs and the hero, which draw engine state.

Every push to `main` runs the tests, builds the site and publishes it to https://mohammedhanafy.github.io (`.github/workflows/deploy.yml`).
