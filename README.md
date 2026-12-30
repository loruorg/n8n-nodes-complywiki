# n8n-nodes-complywiki

[n8n](https://n8n.io) community nodes for [comply.wiki](https://comply.wiki), a free reference to the 12 compliance frameworks that SaaS companies get asked for: SOC 2, ISO 27001, ISO 27701, HITRUST, FedRAMP, GDPR, CCPA, HIPAA, PCI DSS, EU AI Act, DORA and NIST CSF 2.0. No account and no key.

- `comply.wiki` gets a checklist with one n8n item for each checklist item, so you can send it to your issue tracker or a sheet. It also gets the facts of a framework, the controls that several frameworks share, and the dates ahead. An AI agent can use it as a tool.
- `comply.wiki Trigger` starts a workflow some days before a compliance date.

![A workflow in n8n that makes a GitHub issue for each SOC 2 item of comply.wiki, with the items in a table](https://raw.githubusercontent.com/loruorg/n8n-nodes-complywiki/main/store/checklist.png)

## Install

The package is not on npm yet. On a self-hosted n8n, install it from GitHub:

```sh
git clone https://github.com/loruorg/n8n-nodes-complywiki && cd n8n-nodes-complywiki
npm ci && npm run build && npm pack
```

Then install the `.tgz` file in the folder of n8n's community nodes, and restart n8n:

```sh
npm install --prefix ~/.n8n/nodes --omit=peer ./n8n-nodes-complywiki-1.0.0.tgz
```

In Docker, `~/.n8n` is `/home/node/.n8n` in the container.

Tested with n8n 1.123, 2.50 and 3.7.

## comply.wiki node

| Resource | Operation | Result |
| --- | --- | --- |
| Checklist | Get | One item for each checklist item of a framework. `Items` keeps the standing work or the incident steps, `Severity` keeps the warnings or the cautions |
| Framework | Get | Who it applies to, facts, costs, dates, schedule and sources |
| Framework | Get Many | The list of frameworks, with when each one applies |
| Shared Control | Get Many | The controls that your frameworks share, most shared first |
| Date | Get Many | The dates from some days back to some days ahead, with the days that are left |

A checklist item looks like this:

```json
{
  "framework": "SOC 2",
  "section": "Before the observation window opens",
  "item": "Documented risk assessment",
  "response": "Complete",
  "cite": "CC3",
  "severity": null,
  "detail": "Identify risks to your objectives, rate them, and map each to the controls that address it. [...]",
  "url": "https://comply.wiki/soc-2#soc-2--risk-assessment",
  "sectionNotes": [],
  "slug": "soc-2",
  "id": "risk-assessment",
  "kind": "checklist"
}
```

`item` must exist, `response` is the state it must be in, and `cite` is the clause. `slug` and `id` together identify an item. `detail` is Markdown. `sectionNotes` has the remarks of the site that change how the items of a section apply, each with `kind`, `title` and `body`.

When a framework is missing from a shared control, it has no clause for it. An auditor can still ask.

The framework fields list what is on the site now. With an expression, `soc-2` and `SOC 2` both work.

For an AI agent, connect the node to `Tool` of the agent. Let the model choose the framework with this expression:

```
{{ $fromAI('framework', 'The framework, such as SOC 2 or GDPR', 'string') }}
```

## comply.wiki Trigger

Choose the frameworks, or none for all of them, and the days before a date, such as `90, 30, 7`. The trigger looks at the dates once a day, at the hour that you set, in the time zone of the workflow. Each item has the date, `daysUntil`, and in `daysBefore` the number of your list that it is for.

A date gets each number one time only. When n8n or the site was down on the day, the workflow starts up to 7 days late. A test in the editor gives the next date.

## Templates

Import one of these files into n8n:

- [A Jira issue for each SOC 2 item](templates/jira-issue-for-each-soc-2-item.json)
- [A GitHub issue for each SOC 2 item](templates/github-issue-for-each-soc-2-item.json). A second run makes issues only for the items that have none.
- [A Linear issue for each SOC 2 item](templates/linear-issue-for-each-soc-2-item.json), also without duplicates.
- [A Slack message before each compliance date](templates/slack-message-before-each-compliance-date.json)

## Network use

The nodes read JSON files from `https://comply.wiki/api/` when they run, and when you open a framework list in the editor. They send the name and version of the package in the `User-Agent` header and nothing about you or your workflow.

comply.wiki is a reference, not legal advice. Its text is under [the terms of the site](https://comply.wiki/terms): free to use and adapt in your own work, client work included.

## Development

```sh
npm ci
npm run lint
npm run build
npm test
node test/run.mjs stable
```

The last command needs Docker on Linux. It tests the build in a real n8n. Read [CONTRIBUTING.md](CONTRIBUTING.md) before you open a pull request.

Questions about the nodes go to the [issues](https://github.com/loruorg/n8n-nodes-complywiki/issues). For an error on the site, write to corrections@comply.wiki.

## Star History

<a href="https://gitdebt.com/loruorg/n8n-nodes-complywiki?ref=readme">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.gitdebt.com/api/repos/loruorg/n8n-nodes-complywiki/chart.svg?theme=dark&animate=1" />
    <img alt="Cumulative GitHub stars for loruorg/n8n-nodes-complywiki over time" src="https://api.gitdebt.com/api/repos/loruorg/n8n-nodes-complywiki/chart.svg?theme=light&animate=1" />
  </picture>
</a>

## Contributors

<a href="https://gitdebt.com/loruorg/n8n-nodes-complywiki?ref=readme">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.gitdebt.com/api/repos/loruorg/n8n-nodes-complywiki/stats/contributors.svg?theme=dark&animate=1" />
    <img alt="Everyone who has landed commits in loruorg/n8n-nodes-complywiki, ranked by commit count" src="https://api.gitdebt.com/api/repos/loruorg/n8n-nodes-complywiki/stats/contributors.svg?theme=light&animate=1" />
  </picture>
</a>

## License

[MIT](LICENSE) for the code.
