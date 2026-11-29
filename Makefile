# Local dev.
#   make setup    once on a new machine: checks tools, installs everything, database, models, demo data
#   make up       Postgres + backend + web app (http://localhost:3000)
#   make down     stop all of it
#   make backend  backend in the foreground with auto-reload
#   make web      web app in the foreground
#   make test     backend tests (against the buddy_test database), web lint and types
#   make e2e      browser tests against the running stack (after make up and make demo)
#   make profile  what Buddy has learned so far
#   make logs     follow the backend and web logs
#   make psql     database shell
#   make db-reset wipe the dev database (needed after a schema change, until Alembic)
#   make migrate  apply database migrations (Alembic)
#   make demo     load the four demo people (12 days each) and print their sign-ins
#   make recall   embed chat messages that recall can't find yet (after loading old chats)
#   make eval-memory     the memory standard's test set on the real model
#   make rebuild-memory EMAIL=...  re-read one person's chats under the memory standard (replaces their memory)

PORT       ?= 8008
WEB_PORT   ?= 3000
CLAUDE_CMD ?= npx -y @anthropic-ai/claude-code
# Dev-only signing key, stable across restarts. Production sets its own (config.py refuses to start without one).
export JWT_SECRET ?= dev-only-lifelog-signing-key-not-for-production-0001
# Dev-only push notification keys (backend/app/push.py); production makes its own with: python -m app.push keys
export VAPID_PUBLIC_KEY ?= BHagGgzeukYq1HXxBwXU03J9-uz5unrCNp3uQ_eCCP1hcbPVmSEQqYuHXjmwpo7jmaNyeCTCLcPIQ2JsDxGoavQ
export VAPID_PRIVATE_KEY ?= 5MDi5Y5WFlfpoMScfCTEv183wmMjD5UJhGjeTvWkJu0
# This machine's Tailscale name, so `tailscale serve 3000` can open the dev web app on a phone (web/next.config.ts).
export DEV_ORIGIN ?= $(shell tailscale status --json 2>/dev/null | python3 -c "import json,sys; print(json.load(sys.stdin)['Self']['DNSName'].rstrip('.'))" 2>/dev/null)
RUN = .run
SEED = cd backend && uv run python -m demo.seed && uv run python -m app.recall backfill

.PHONY: setup tools up down db db-reset test-db migrate demo recall eval-memory rebuild-memory e2e backend backend-bg web web-bg \
	test profile logs psql

# Safe to run again: it never wipes data, and loads the demo people only into an empty database.
setup: tools test-db
	cd backend && uv sync
	cd web && npm install
	cd backend && uv run alembic upgrade head
	@echo "Downloading the voice and recall models once (about 1 GB)..."
	cd backend && uv run python -c "from app import recall, voice; voice._model(); recall.embed(['query: hello'])"
	@if [ "$$(docker compose exec -T db psql -U buddy -tAc 'SELECT count(*) FROM users')" = "0" ]; then $(SEED); \
		else echo "OK the database already has accounts: demo data left alone"; fi
	@echo "DONE. Start it with: make up"

tools:
	@command -v docker >/dev/null || { echo "FAIL docker is not installed: https://docs.docker.com/engine/install/"; exit 1; }
	@docker info >/dev/null 2>&1 || { echo "FAIL docker is not running, or this user can't use it"; exit 1; }
	@command -v uv >/dev/null || { echo "FAIL uv is not installed: curl -LsSf https://astral.sh/uv/install.sh | sh"; exit 1; }
	@command -v node >/dev/null || { echo "FAIL Node.js is not installed (20.9 or newer)"; exit 1; }
	@node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 20 || (a === 20 && b >= 9) ? 0 : 1)' \
		|| { echo "FAIL Node.js 20.9 or newer is needed, found $$(node --version)"; exit 1; }
	@echo "OK docker, uv and node $$(node --version)"

up: backend-bg web-bg

down:
	-kill $$(cat $(RUN)/backend.pid $(RUN)/web.pid 2>/dev/null) 2>/dev/null; rm -f $(RUN)/*.pid
	docker compose down

db:
	docker compose up -d --wait db

db-reset:
	docker compose down -v
	docker compose up -d --wait db

migrate: db
	cd backend && uv run alembic upgrade head

demo: migrate
	$(SEED)

recall: migrate
	cd backend && uv run python -m app.recall backfill

# Memory standard (docs/memory-standard.md): the test set on the real model, and re-reading one person's chats.
eval-memory:
	cd backend && CLAUDE_CMD="$(CLAUDE_CMD)" uv run python -m evals.memory

rebuild-memory: migrate
	cd backend && CLAUDE_CMD="$(CLAUDE_CMD)" uv run python -m demo.rebuild_memory $(EMAIL)

# The backend only listens on localhost: the browser reaches it through the web app, never directly.
backend: migrate
	cd backend && CLAUDE_CMD="$(CLAUDE_CMD)" uv run uvicorn app.main:app --reload --host 127.0.0.1 --port $(PORT)

backend-bg: migrate
	@mkdir -p $(RUN)
	cd backend && uv sync -q
	CLAUDE_CMD="$(CLAUDE_CMD)" nohup backend/.venv/bin/uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port $(PORT) \
		> $(RUN)/backend.log 2>&1 & echo $$! > $(RUN)/backend.pid
	@for i in $$(seq 30); do curl -sf localhost:$(PORT)/docs >/dev/null && echo "OK backend on :$(PORT)" && exit 0; sleep 1; done; \
		cat $(RUN)/backend.log; exit 1

web:
	cd web && BACKEND_URL=http://127.0.0.1:$(PORT) npm run dev -- --port $(WEB_PORT)

web-bg:
	@mkdir -p $(RUN)
	cd web && npm install --silent
	BACKEND_URL=http://127.0.0.1:$(PORT) nohup web/node_modules/.bin/next dev web --port $(WEB_PORT) \
		> $(RUN)/web.log 2>&1 & echo $$! > $(RUN)/web.pid
	@for i in $$(seq 60); do curl -sf localhost:$(WEB_PORT) >/dev/null && echo "OK web on http://localhost:$(WEB_PORT)" && exit 0; sleep 1; done; \
		cat $(RUN)/web.log; exit 1

test-db: db
	docker compose exec -T db sh -c "psql -U buddy -tAc \"SELECT 1 FROM pg_database WHERE datname='buddy_test'\" | grep -q 1 || createdb -U buddy buddy_test"

test: test-db
	cd backend && uv run pytest -q
	cd web && npm run -s lint && npx tsc --noEmit

e2e:
	cd web && npx playwright test

profile:
	docker compose exec -T db psql -U buddy buddy -c \
		"SELECT i.user_id AS user, i.name, i.status, f.key, f.value FROM interests i LEFT JOIN facts f ON f.interest_id = i.id ORDER BY i.user_id, i.id, f.id"

logs:
	tail -f $(RUN)/backend.log $(RUN)/web.log

psql:
	docker compose exec db psql -U buddy buddy
