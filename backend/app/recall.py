"""Recall from old chats: the user's own past messages, embedded with a self-hosted multilingual-e5-small
(English and Urdu, ONNX on the CPU), so a new message can bring back a related one from any earlier chat.

Backfill chats written before this existed: uv run python -m app.recall backfill
"""

import logging
import sys
from datetime import datetime
from functools import cache
from zoneinfo import ZoneInfo

import numpy as np
import onnxruntime
from huggingface_hub import snapshot_download
from sqlalchemy import or_, select, text
from sqlalchemy.dialects.postgresql import insert
from tokenizers import Tokenizer

from app import config
from app.db import Conversation, Recollection, Session

log = logging.getLogger("uvicorn.error")

REPO = "intfloat/multilingual-e5-small"
LIMIT = 5
# e5 scores everything high, so only close matches count. Measured on the demo data (4 people, 368 messages), with 16
# new messages about an older chat and 11 about something never discussed: the best match scored 0.825-0.897 for the
# first kind and 0.803-0.855 for the second. At 0.85, 14 of 16 recall something on topic (31 on-topic and 6 off-topic
# snippets in all) and 1 of 11 recalls one stray snippet. 0.86 drops the stray and 2 real recalls; 0.84 adds 11
# on-topic snippets and 1 more stray. The demo data is English; Urdu scores lower (the right match got 0.837-0.872
# Urdu to Urdu and 0.825 Urdu to English in a small check), so Urdu messages recall less often.
THRESHOLD = 0.85


@cache
def _model() -> tuple[Tokenizer, onnxruntime.InferenceSession]:
    # ponytail: one in-process model on the API box, like voice.py, loaded by the first chat message after a restart
    # (3-8 s, about 0.8 GB of RAM); warm it at startup or move it to its own service if that starts to hurt
    folder = snapshot_download(REPO, allow_patterns=["onnx/tokenizer.json", f"onnx/{config.RECALL_MODEL}"])
    tokenizer = Tokenizer.from_file(f"{folder}/onnx/tokenizer.json")
    tokenizer.enable_truncation(512)
    tokenizer.enable_padding()
    return tokenizer, onnxruntime.InferenceSession(f"{folder}/onnx/{config.RECALL_MODEL}",
                                                   providers=["CPUExecutionProvider"])


def embed(texts: list[str]) -> list[list[float]]:
    """e5 expects a "query: " prefix on search text and "passage: " on stored text."""
    tokenizer, model = _model()
    batch = tokenizer.encode_batch(texts)
    ids = np.array([e.ids for e in batch])
    mask = np.array([e.attention_mask for e in batch])
    hidden = model.run(None, {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)})[0]
    return ((hidden * mask[..., None]).sum(1) / mask.sum(1, keepdims=True)).tolist()  # mean over real tokens


def search(user_id: int, said: str, conversation_id: int | None, window_start: int, tz: str) -> list[dict]:
    """Up to LIMIT of the user's earlier messages closest to `said`, skipping this chat's messages from
    `window_start` on (the model already sees those). Never raises: without recall the chat still replies."""
    try:
        query = embed([f"query: {said}"])[0]
        distance = Recollection.embedding.cosine_distance(query)
        with Session() as s:
            # Keep walking the index past other people's rows until LIMIT of this user's are found.
            s.execute(text("SET LOCAL hnsw.iterative_scan = strict_order"))
            rows = s.execute(
                select(Recollection.at, Recollection.text, Conversation.title, distance)
                .join(Conversation, Conversation.id == Recollection.conversation_id)
                .where(Recollection.user_id == user_id,
                       or_(Recollection.conversation_id != conversation_id, Recollection.message_index < window_start))
                .order_by(distance).limit(LIMIT)
            ).all()
    except Exception:
        log.exception("recall failed for user %s; replying without it", user_id)
        return []
    return [{"day": f"{at.astimezone(ZoneInfo(tz)):%A %d %B %Y}", "title": title, "text": t, "similarity": 1 - d}
            for at, t, title, d in rows if 1 - d >= THRESHOLD]


def remember(user_id: int, conversation_id: int, index: int, at: str, said: str) -> None:
    """Background, after each exchange. A failure only loses recall of this one message until the next backfill."""
    try:
        _store([(user_id, conversation_id, index, datetime.fromisoformat(at), said)])
    except Exception:
        log.exception("could not embed message %s of chat %s", index, conversation_id)


def _store(rows: list[tuple]) -> None:
    vectors = embed([f"passage: {r[4]}" for r in rows])
    values = [{"user_id": u, "conversation_id": c, "message_index": i, "at": at, "text": t, "embedding": v}
              for (u, c, i, at, t), v in zip(rows, vectors)]
    with Session.begin() as s:
        s.execute(insert(Recollection).values(values).on_conflict_do_nothing())


def backfill() -> int:
    """Embed every user message not embedded yet. Safe to run again."""
    # ponytail: reads every chat at once; page through conversations by id when that outgrows memory
    with Session() as s:
        done = set(s.execute(select(Recollection.conversation_id, Recollection.message_index)).all())
        todo = [(c.user_id, c.id, i, datetime.fromisoformat(m["at"]), m["text"])
                for c in s.scalars(select(Conversation))
                for i, m in enumerate(c.transcript) if m["role"] == "user" and (c.id, i) not in done]
    for start in range(0, len(todo), 64):
        _store(todo[start:start + 64])
    return len(todo)


if __name__ == "__main__":
    if sys.argv[1:] != ["backfill"]:
        sys.exit("usage: python -m app.recall backfill")
    print(f"OK embedded {backfill()} messages")
