"""Re-read one person's chats under the current memory standard (docs/memory-standard.md), oldest message first, and
rebuild what Lifelog remembers about them from scratch. Their own edits to memory are lost. One model call per message.

    uv run python -m demo.rebuild_memory hammad@lifelog.dev
"""
import sys
from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select

from app import llm
from app.db import Conversation, Fact, Interest, Session, User
from app.main import _known, _remember


def rebuild(email: str) -> None:
    with Session.begin() as s:
        user = s.scalar(select(User).where(User.email == email))
        if user is None:
            sys.exit(f"FAIL no account for {email}")
        user_id, tz = user.id, ZoneInfo(user.timezone)
        s.execute(delete(Fact).where(Fact.interest_id.in_(select(Interest.id).where(Interest.user_id == user_id))))
        s.execute(delete(Interest).where(Interest.user_id == user_id))  # mention days go with them
        chats = s.scalars(select(Conversation.transcript).where(Conversation.user_id == user_id)).all()
    turns = sorted((m["at"], i, t) for t in chats for i, m in enumerate(t) if m["role"] == "user")

    for n, (at, i, transcript) in enumerate(turns, 1):
        recent = transcript[max(0, i - 2):i + 2]  # what learn() sees live: the message, its reply, the turn before
        with Session() as s:
            found = llm.extract(*_known(s, user_id), recent)
        when = datetime.fromisoformat(at)
        with Session.begin() as s:
            for statement in found["statements"]:
                _remember(s, user_id, when.astimezone(tz).date(), statement, recent, when)
        kept = [f'{x["category"]}:{x["topic"] or x["about"]}' for x in found["statements"] if x["serious"] == "yes"]
        print(f"{n}/{len(turns)} {at[:10]} {', '.join(kept) or '-'}", flush=True)
    print("DONE")


if __name__ == "__main__":
    rebuild(sys.argv[1])
