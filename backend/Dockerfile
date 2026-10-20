# Lifelog API. Migrations run as a separate one-off step (see docker-compose.prod.yml), never on app start,
# so several replicas can't race each other on the schema.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy APP_ENV=production
WORKDIR /app
COPY --from=ghcr.io/astral-sh/uv:0.11.32 /uv /usr/local/bin/uv

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project --no-cache

COPY app ./app
COPY migrations ./migrations
COPY alembic.ini ./

RUN useradd --create-home --uid 10001 app
USER app

# The Whisper model for voice notes is baked in, so the container never downloads at runtime.
ARG WHISPER_MODEL=small
ENV WHISPER_MODEL=$WHISPER_MODEL
RUN .venv/bin/python -c "import os, faster_whisper; faster_whisper.download_model(os.environ['WHISPER_MODEL'])"
# So is the embedding model for recall from old chats (see app/recall.py); model_qint8_avx512_vnni.onnx is smaller.
ARG RECALL_MODEL=model.onnx
ENV RECALL_MODEL=$RECALL_MODEL
RUN .venv/bin/python -c "import os, huggingface_hub; huggingface_hub.snapshot_download('intfloat/multilingual-e5-small', \
    allow_patterns=['onnx/tokenizer.json', 'onnx/' + os.environ['RECALL_MODEL']])"
ENV HF_HUB_OFFLINE=1

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz')"
# Only the web container can reach this one (it is not published), so "*" trusts just web. Web forwards exactly one
# X-Forwarded-For address, the one the edge proxy added: given several, uvicorn would take the first, client-written one.
CMD [".venv/bin/uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", \
     "--proxy-headers", "--forwarded-allow-ips", "*"]
