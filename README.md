# problem-solving-mcp

**An MCP server that makes AI agents solve problems the way a good consultant would:
frame the problem first, then structure, prioritize and synthesize. No jumping to solutions.**

Works with any MCP client: Claude Code, Claude Desktop, Cursor, VS Code / Copilot and others.

> **Status:** early. The server, six playbooks and the test suite are done; a hosted instance is not
> public yet. You can run it locally today (see [Getting started](#getting-started)).

---

## The problem

Ask a language model a hard question ("Why is our onboarding so slow?", "Should we enter market X?")
and it usually answers right away: a confident list of ideas, built on a question nobody has
clarified. What is missing is the boring but decisive part of problem solving:

- What exactly is the question, who decides, and how is success measured?
- Is the problem broken down into parts that do not overlap and leave nothing out?
- Which of those parts actually matter, and which analysis would prove or kill each hypothesis?
- Does the final answer lead with the conclusion and hold up under its own evidence?

A prompt can *ask* for all of this. It cannot *check* it. Models skip steps, declare a tree "MECE"
without looking, and drift back into brainstorming.

## The idea

This server gives the agent a fixed process and a set of tools that **validate each step and say
what comes next**. The model still does all the thinking; the server is the reviewer that sends it
back when something is missing.

```
1. frame_problem      question, decision maker, success criteria, timeframe, constraints, scope
2. choose_approach    hypothesis-driven, issue tree, root cause, prioritization, ...
3. get_playbook       steps, checkpoints, output template and pitfalls of that approach
4. check_issue_tree   structural checks + targeted MECE questions the model has to answer
5. prioritize         impact vs. effort vs. confidence, the 80/20 cut
6. plan_analyses      every focus hypothesis needs an analysis, a data source and a kill criterion
7. synthesize         pyramid check: answer first, then arguments, then evidence
```

Every result contains `ok`, the concrete issues, and a `nextStep`. A step that fails blocks itself
until it is fixed.

### What it looks like

```
User:    /solve Our onboarding takes too long
Agent  → frame_problem(...)        ← "successCriteria is not measurable"
Agent:   How do you measure "too long"? Who decides on changes?
User:    Time to first value under 3 days, Head of CS
Agent  → frame_problem(...)        ← ok, nextStep: choose_approach
Agent  → get_playbook("issue-tree")
Agent  → check_issue_tree({...})   ← "branch 'Tools' has one child; 2 leaves without hypothesis"
Agent  → check_issue_tree({...})   ← ok
Agent:   Here is the tree, prioritized by leverage ...
```

## Why an MCP server and not just a prompt?

Every tool here has to pass one test: *would the result be worse if the playbook were simply pasted
into the prompt?* If not, it does not belong in the server. What a server adds:

| | |
|---|---|
| **Validate** | Deterministic checks on the problem statement, the issue tree, the work plan and the synthesis, with concrete gaps instead of "looks good" |
| **Steer** | A fixed order: no solutions before the problem is framed and the tree passes |
| **Force reflection** | Where code cannot judge (is this branch really MECE?), the server asks targeted questions and only passes once each one has a real answer |
| **Produce usable output** | Every passing step returns `structuredContent` (JSON) plus ready-made Markdown: problem statement, issue tree (also as a Mermaid diagram), priorities, work plan, synthesis. That drops straight into existing dashboards, docs, wikis or tickets instead of living only in a chat |
| **Stay portable** | One server, every MCP client, no vendor-specific prompt setup |

### What code can check, and what it can't

`check_issue_tree` checks **structure** deterministically: duplicate or near-duplicate branches,
nodes with a single child, unbalanced depth, leaves without a hypothesis, too many items per level.

Whether branches are **semantically** mutually exclusive and collectively exhaustive, code cannot
judge. So the tool returns questions instead ("Do 'cost' and 'efficiency' overlap? Which case falls
under no branch?"). The model answers them in the next call as `meceAnswers`. Question ids are
hashes of the branch, so an answer goes stale as soon as the branch changes, and one-word answers
like "ok" do not count.

## Tools, prompts, resources

| Name | Kind | Purpose |
|---|---|---|
| `frame_problem` | tool | Validates the problem statement, returns gaps and the next step |
| `choose_approach` | tool | Problem traits in, recommended approach with reasoning and the full option matrix out |
| `get_playbook` | tool | Steps, checkpoints, output template and pitfalls of one approach |
| `check_issue_tree` | tool | Structural checks + MECE questions the model has to answer |
| `prioritize` | tool | Scores branches by impact, effort and confidence, returns the 80/20 cut |
| `plan_analyses` | tool | Checks that each focus hypothesis has an analysis, data source and kill criterion |
| `synthesize` | tool | Checks a synthesis against the pyramid structure |
| `solve` | prompt | Entry point for users: `/solve <problem>` |
| `problem-solving://modules/<id>` | resource | The playbooks as Markdown |

### Playbooks

Each approach is a Markdown file in [`modules/`](modules/), written in our own words and based on
well-known methods:

- **Issue tree** – MECE decomposition of a question
- **Hypothesis-driven** – start from a first answer and try to kill it
- **Root cause** – 5 Whys, fishbone
- **Prioritization** – impact/effort, 80/20
- **Pyramid synthesis** – SCQA, answer first
- **Decision matrix** – choosing between options

Their frontmatter (`when_to_use`, `avoid_when`, `signals`, `fits`) drives `choose_approach`. Adding a
playbook means adding one Markdown file.

## Design principles

- **The client brings the model.** No LLM runs on the server, no API keys, no cost per call.
- **Stateless.** The current state (framing, tree, scores) travels in the tool arguments. Nothing is
  stored, there is no login and no user data.
- **Small and checkable.** A handful of good playbooks rather than twenty; every check is unit
  tested.
- **Runs on Cloudflare Workers.** TypeScript, MCP over Streamable HTTP, no cold start.

## Getting started

Requirements: Node.js 20 or newer.

```sh
git clone https://github.com/Schubijaner/problem-solving-mcp.git
cd problem-solving-mcp
npm install
npm run dev        # → http://localhost:8787/mcp
```

If npm says the install scripts of `esbuild`/`workerd` were not run, approve them once with
`npm approve-scripts esbuild workerd`.

### Connect a client

**Claude Code**

```sh
claude mcp add --transport http ps http://localhost:8787/mcp
```

Then type `/solve <your problem>` or simply describe a problem and ask the agent to use the
problem-solving tools.

**Cursor, VS Code and other clients** – add an HTTP MCP server pointing at
`http://localhost:8787/mcp` in the client's MCP settings.

**MCP Inspector** – call the tools one by one:

```sh
npx @modelcontextprotocol/inspector
```

### Deploy your own instance

The Worker in `packages/mcp-server` deploys with Wrangler (`npm run deploy`). By default
`workers_dev = false`, because the reference instance is only reachable through a website's service
binding. For a standalone public instance, set `workers_dev = true` in
[`wrangler.toml`](packages/mcp-server/wrangler.toml) or add a route, and put a rate limit in front.

## Project structure

```
modules/                 Playbooks (Markdown + frontmatter)
packages/
  core/                  Framing, approach, tree, prioritization, analyses and synthesis checks
  mcp-server/            Cloudflare Worker: MCP tools, prompt, resources
scripts/
  bundle-modules.mjs     Bundles modules/*.md into the Worker (Workers have no file system)
```

## Development

```sh
npm test           # vitest: core checks + MCP round trips
npm run typecheck
```
