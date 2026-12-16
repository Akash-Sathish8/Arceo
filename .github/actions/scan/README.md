# Arceo Agent Security Scan — GitHub Action

Scan AI agent code on every pull request. On each run, Arceo extracts the agent's tool tree, computes a **blast-radius score** (0–100), detects **dangerous risk-label chains** (e.g. `touches_pii → sends_external`), and posts a markdown report as a PR comment. See [Verdict logic](#verdict-logic) for what fails the build.

Setup page: https://arceoai.app/github-action

## Quick start (free, no API key)

Create `.github/workflows/arceo.yml` in your repo:

```yaml
name: Arceo

on: pull_request

permissions:
  contents: read
  pull-requests: write
  id-token: write

jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: Akash-Sathish8/Arceo/.github/actions/scan@v1
```

Open a PR and the scan runs. That's all.

**How it's free with no key:** `id-token: write` lets the workflow ask GitHub for a short-lived OIDC token that says which repository it is running in. The action sends that token (minted for the Arceo URL as its audience) instead of an API key; Arceo checks GitHub's signature, issuer, audience and expiry (`backend/github_oidc.py`). Free scans are capped per GitHub account per day and read at most 25 files a run. When the cap is hit, or on a PR from a fork (GitHub gives those no identity token), the action prints a warning and a step summary saying the scan **did not run**, and exits 0.

## With an API key (Arceo workspace or self-hosted)

1. **Generate an API key.** In Arceo: Settings → API Keys → "New Key." Copy it once; you won't see it again.
2. **Add it to your repo's secrets** as `ARCEO_API_KEY`.
3. Use the workflow above, without `id-token: write`, and add:

```yaml
      - uses: Akash-Sathish8/Arceo/.github/actions/scan@v1
        with:
          api-key: ${{ secrets.ARCEO_API_KEY }}
          # Only for a self-hosted server:
          # api-url: https://arceo.your-company.com
```

With a key, an explicitly empty `api-url` (e.g. an unset secret) is an error rather than a fall-back to hosted Arceo, so a self-hosted team's code is never sent to the hosted server by mistake.

## Inputs

| Name | Default | Description |
|---|---|---|
| `api-key` | _(none)_ | Optional. An Arceo API key. Leave it out for the free scan. |
| `api-url` | `https://app.arceoai.app` | The Arceo server. Set it only for a self-hosted server. |
| `threshold` | `60` | Agents scoring at or above `threshold - 20` get a WARN (see Verdict logic). |
| `comment-mode` | `pr-comment` | `pr-comment` posts the report to the PR; `none` skips the comment but still writes to the step summary. |
| `paths` | `.py,.ts,.tsx,.js,.jsx,.mjs` | Comma-separated extensions to scan. |
| `max-files` | `25` | Cap on files sent per run. |
| `github-token` | `${{ github.token }}` | Used for posting PR comments — defaults to the workflow's token. |

## What gets scanned

The action filters changed files by extension and a substring scan for LLM SDK indicators (`anthropic`, `openai`, `langchain`, `@tool`, `messages.create`, `crewai`, MCP, AutoGen, LlamaIndex, etc.). Only files that look like agents are sent to Arceo — your other source code is ignored.

## Exit codes

- `0`: `pass` or `warn`, or a free scan that did not run (daily cap, fork PR), reported as a warning
- `1`: `fail`, or a setup error (bad key, missing `id-token: write`, server unreachable)

## Verdict logic

The gate fails on what the scanner **can't vouch for**, not on raw power (`scan_files` in `backend/main.py`). An honest, fully-classified, powerful agent warns; it does not break the build.

| Verdict | Trigger |
|---|---|
| `fail` | any critical chain, OR more than 25% of actions unclassifiable, OR an agent that can execute arbitrary code/shell, OR more than 25% of files unreadable |
| `warn` | no fail reason, and `max_blast_radius >= threshold - 20` |
| `pass` | otherwise |

## Local testing

You can run the script directly against a local Arceo backend:

```bash
ARCEO_API_KEY=ag_xxx ARCEO_API_URL=http://localhost:8000 \
  python .github/actions/scan/run.py
```

Or run the action in a local GitHub runner with [`act`](https://github.com/nektos/act):

```bash
act pull_request \
  -s ARCEO_API_KEY=ag_xxx \
  -s ARCEO_API_URL=http://host.docker.internal:8000
```

## Cost guardrails

The action enforces caps to prevent runaway Haiku spend:
- Max 25 files per scan (`max-files` input)
- Max 200KB per file (server-side)
- Quick substring filter happens client-side before any LLM call
