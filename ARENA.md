# Mirage Arena · Start here

[Play the live game](https://atharvdhiman.github.io/Mirage/arena/) · [Two signed results](https://atharvdhiman.github.io/Mirage/arena/#/arena/proof) · [Judge notes](submission/magicblock/README.md) · [Owner checklist](submission/magicblock/OWNER.md) · [Technical guide](docs/arena/README.md) · [Tests](submission/magicblock/VERIFICATION.md)

With Node 22.19 and npm 11.6.2 in the extracted directory, run the commands below. Use `npm.cmd` in Windows PowerShell.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run arena:build
npm run arena:preview
```

Visit [the local game](http://127.0.0.1:4209/arena.html#/arena). The live site and Practice need no backend installation. For signed local rooms, open two separate browser profiles. For Devnet, use only isolated test accounts and faucet tokens.

The source ZIP contains the web app, programs, IDLs, lockfiles, tests, fixtures and Arena materials. The [Git branch](https://github.com/AtharvDhiman/Mirage/tree/magicblock-arena) also preserves the earlier project's unrelated materials. Only the Arena and regression commands are intended for this curated archive. Packaging requires Git history. To reproduce the exact hosted bundle from the branch, build commit `a6146c7c47e230e0da908e317cf811d5d9a68d00`. Later documentation and evidence commits can package those same files with `npm run arena:package -- --site-revision=a6146c7c47e230e0da908e317cf811d5d9a68d00`. The packager checks ancestry and unchanged application inputs. The site ZIP contains only the contents of `/Mirage/arena/`. Its links to Lens and Story expect the parent site.
