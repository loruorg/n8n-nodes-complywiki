# Contributing

For a large change, open an [issue](https://github.com/loruorg/n8n-nodes-complywiki/issues) first. An error in a checklist, a date or a cost belongs to the site: write to corrections@comply.wiki.

Run the checks before you open a pull request:

```sh
npm ci
npm run format:check
npm run lint
npm run build
npm test
node test/run.mjs stable
```

The last one needs Docker on Linux. It installs the build in a real n8n and reads the live data of comply.wiki. A second n8n has a clock that the test moves, to check the trigger over several days.

- The nodes have no run-time dependencies and read no files or environment variables. [n8n's rules for verified nodes](https://docs.n8n.io/connect/create-nodes/build-your-node/reference/verification-guidelines) ask for both.
- Tick the box for the [Contributor License Agreement](CONTRIBUTOR_LICENSE_AGREEMENT.md) in the pull request.

Report a vulnerability in private, with a [security advisory](https://github.com/loruorg/n8n-nodes-complywiki/security/advisories/new) or to corrections@comply.wiki.
