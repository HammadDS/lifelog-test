# Local dev.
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
RUN = .run

.PHONY: up down db db-reset migrate demo recall eval-memory rebuild-memory e2e backend backend-bg web web-bg test profile logs psql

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
	cd backend && uv run python -m demo.seed && uv run python -m app.recall backfill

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

test: db
	docker compose exec -T db sh -c "psql -U buddy -tAc \"SELECT 1 FROM pg_database WHERE datname='buddy_test'\" | grep -q 1 || createdb -U buddy buddy_test"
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
