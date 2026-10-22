---
name: setup
description: Set up Lifelog on this machine from a fresh clone (tools, dependencies, models, database, demo data) and get it running, so that afterwards `make up` is all it takes. Use when someone types /setup, has just cloned the repo, or the app won't start on a new machine.
disable-model-invocation: true
---

# Set up Lifelog

Done means: the app answers at http://localhost:3000, and from now on `make up` alone starts it (`make down` stops it).

## 1. Run the setup

From the repo root: `make setup`. It is safe to run again: it never wipes data, and it loads the demo people only
into an empty database. In order, it:

1. checks that docker is installed and running, and that uv and Node.js 20.9+ are there
2. starts Postgres with pgvector in docker (port 5434) and creates `buddy_test` for `make test`
3. installs the backend (`uv sync`, which also fetches Python 3.12) and web (`npm install`) dependencies
4. applies the database migrations
5. downloads the voice note model (Whisper small) and the recall model (multilingual-e5-small), about 1 GB, once
6. loads the four demo people, only if there are no accounts yet

## 2. If a step fails

| What it says | What to do |
|---|---|
| `FAIL docker is not installed` / `not running` | Install Docker Engine (with compose) or start it. On Linux the user may need the `docker` group. Ask before running anything with sudo. |
| `FAIL uv is not installed` | `curl -LsSf https://astral.sh/uv/install.sh \| sh`, then a new shell. Ask first. |
| `FAIL Node.js ...` | Install Node.js 20.9 or newer (nvm or the system package). Ask first. |
| `port is already allocated` (5434) | Something else holds it: `docker ps`, `ss -ltnp \| grep 5434`. Don't stop containers you didn't start without asking. |
| collation version mismatch, or a database left over from the old alpine image | `make db-reset`, then `make setup`. This deletes all local data: confirm with the user first. |
| a model download fails | Network or Hugging Face trouble. Run `make setup` again; finished steps are skipped. |

Fix the cause, then run `make setup` again rather than doing its steps by hand.

## 3. Access to Claude

Chat replies, memory and journal entries come from Claude. Locally the Makefile routes them through the Claude Code CLI
on the user's own login (`CLAUDE_CMD`). With an API key instead, export `ANTHROPIC_API_KEY` and use `make up CLAUDE_CMD=`.

Check that it answers:

```
cd backend && CLAUDE_CMD="npx -y @anthropic-ai/claude-code" uv run python -c "from app import llm; print(llm.reply('', [{'role': 'user', 'text': 'hi', 'at': 'x'}]))"
```

If it reports no login, the user has to log in themselves (it is interactive): suggest they type
`! npx -y @anthropic-ai/claude-code` and follow the prompts, then check again.

## 4. Prove it runs

1. `make up`: expect `OK backend on :8008` and `OK web on http://localhost:3000`.
2. `curl -s -o /dev/null -w "%{http_code}" localhost:3000/signin` prints 200.
3. Report in a few lines:
   - The URL.
   - The demo sign-ins: `hammad@lifelog.dev`, `ayesha@lifelog.dev`, `zainab@lifelog.dev` and `faraz@lifelog.dev`, password `lifelog-demo-2026`. Give these only if setup loaded them; otherwise the database already had its own accounts.
   - Whether the Claude check passed.
   - Anything skipped.
   - That from now on it's just `make up` (and `make down`).
