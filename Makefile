.PHONY: setup db api web dev test lint clean model

API_DIR := apps/api
WEB_DIR := apps/web

setup: model
	cd $(API_DIR) && uv sync --extra dev
	cd $(WEB_DIR) && npm install

model:
	cd $(API_DIR) && uv run python scripts/download_model.py

db:
	docker compose up -d
	@echo "Waiting for Postgres..."
	@until docker compose exec -T postgres pg_isready -U eko -d eko >/dev/null 2>&1; do sleep 1; done
	@echo "Postgres ready."

api:
	cd $(API_DIR) && EKO_DATABASE_URL=postgresql://eko:eko@localhost:5432/eko uv run eko-api

web:
	cd $(WEB_DIR) && npm run dev

dev: db
	@echo "Starting EKO (api + web)..."
	@trap 'kill 0' INT TERM; \
	(cd $(API_DIR) && EKO_DATABASE_URL=postgresql://eko:eko@localhost:5432/eko uv run eko-api) & \
	(cd $(WEB_DIR) && npm run dev) & \
	wait

test:
	cd $(API_DIR) && uv run pytest

lint:
	cd $(API_DIR) && uv run ruff check .
	cd $(WEB_DIR) && npm run lint

clean:
	docker compose down
	rm -rf $(API_DIR)/.pytest_cache $(API_DIR)/.ruff_cache
