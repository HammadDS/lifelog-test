"""Load the demo people (demo/*.json, checked by demo/check.py) as real accounts, replacing earlier copies.

Run `make demo`. Each person signs in with their @lifelog.dev email and the demo password printed at the end.
Days in the files are offsets from the latest Monday whose evening is over, so weekdays in the stories line up
and nothing lands in the future.
"""

import io
import json
import sys
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from PIL import Image, ImageDraw
from sqlalchemy import select

from app.db import (Conversation, Entry, Fact, Interest, Mention, Notification, Photo, Reflection, Session, User,
                    now)
from app.main import _record_engagement, erase_user
from app.security import hash_password
from demo.check import problems

HERE = Path(__file__).parent
DEMO_PASSWORD = "lifelog-demo-2026"  # dev only; these accounts exist only in local databases

PALETTES = {
    "bread": ((250, 226, 196), (214, 168, 120)), "sourdough": ((236, 222, 205), (180, 140, 105)),
    "park": ((255, 170, 110), (95, 140, 90)), "fabric": ((20, 90, 70), (12, 60, 48)),
    "books": ((233, 225, 210), (196, 180, 156)), "gym": ((42, 46, 56), (20, 22, 28)),
    "desk": ((210, 220, 232), (150, 165, 185)), "sky": ((120, 170, 230), (255, 196, 150)),
    "food": ((255, 236, 210), (230, 170, 110)), "coffee": ((214, 190, 160), (120, 84, 60)),
}


def anchor_day(tz: ZoneInfo) -> date:
    local = now().astimezone(tz)
    last_full = local.date() if local.hour >= 23 else local.date() - timedelta(days=1)
    return last_full - timedelta(days=last_full.weekday())


def at(day: date, hhmm: str, tz: ZoneInfo, minutes: int = 0) -> datetime:
    h, m = map(int, hhmm.split(":"))
    return (datetime.combine(day, time(h, m), tz) + timedelta(minutes=minutes)).astimezone(timezone.utc)


def picture(kind: str) -> tuple[bytes, int, int]:
    """Simple drawn stand-ins for photos, so the demo has pictures without shipping image files."""
    w, h = (1200, 1500) if kind in ("fabric", "books") else (1600, 1200)
    top, bottom = PALETTES[kind]
    img = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / h
        d.line([(0, y), (w, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip(top, bottom)))
    if kind in ("bread", "sourdough", "food"):
        d.ellipse([w * 0.18, h * 0.32, w * 0.82, h * 0.82], fill=(150, 92, 48) if kind == "bread" else (196, 140, 86))
        for i in range(4):
            x = w * (0.32 + i * 0.12)
            d.line([(x, h * 0.42), (x + w * 0.06, h * 0.72)], fill=(236, 200, 150), width=14)
    elif kind in ("park", "sky"):
        d.ellipse([w * 0.62, h * 0.12, w * 0.8, h * 0.36], fill=(255, 232, 190))
        for i in range(6):
            x = w * (0.05 + i * 0.17)
            d.ellipse([x, h * 0.55, x + w * 0.16, h * 0.85], fill=(60, 110, 70) if kind == "park" else (70, 80, 110))
    elif kind == "fabric":
        for row in range(0, h, 120):
            for col in range(0, w, 120):
                cx, cy = col + (60 if (row // 120) % 2 else 0), row
                d.polygon([(cx, cy - 26), (cx + 26, cy), (cx, cy + 26), (cx - 26, cy)], fill=(214, 178, 92))
    elif kind == "books":
        colors = [(140, 60, 50), (40, 80, 110), (200, 150, 60), (60, 100, 70), (110, 70, 120)]
        for i in range(9):
            x = w * 0.08 + i * w * 0.095
            d.rectangle([x, h * (0.25 + (i % 3) * 0.04), x + w * 0.08, h * 0.85], fill=colors[i % 5])
    elif kind == "gym":
        d.rectangle([w * 0.15, h * 0.47, w * 0.85, h * 0.53], fill=(190, 190, 195))
        for x in (0.18, 0.24, 0.70, 0.76):
            d.rectangle([w * x, h * 0.3, w * (x + 0.05), h * 0.7], fill=(230, 90, 60))
    elif kind == "desk":
        d.rectangle([w * 0.2, h * 0.18, w * 0.8, h * 0.62], fill=(30, 34, 44))
        for i in range(8):
            d.rectangle([w * 0.24, h * (0.23 + i * 0.045), w * (0.3 + (i * 37 % 40) / 100), h * (0.25 + i * 0.045)],
                        fill=(120, 200, 160) if i % 3 else (240, 180, 90))
    elif kind == "coffee":
        d.ellipse([w * 0.32, h * 0.25, w * 0.68, h * 0.75], fill=(245, 240, 232))
        d.ellipse([w * 0.37, h * 0.32, w * 0.63, h * 0.68], fill=(110, 70, 45))
    out = io.BytesIO()
    img.save(out, "WEBP", quality=82)
    return out.getvalue(), w, h


def load(data: dict) -> dict:
    tz = ZoneInfo(data["person"]["timezone"])
    anchor = anchor_day(tz)
    email = data["person"]["email"].lower()
    with Session() as s:
        old = s.scalar(select(User.id).where(User.email == email))
    if old:
        erase_user(old)

    counts = {"chats": 0, "messages": 0, "photos": 0, "notifications": 0}
    with Session.begin() as s:
        user = User(email=email, password_hash=hash_password(DEMO_PASSWORD), name=data["person"]["name"],
                    timezone=data["person"]["timezone"], email_verified_at=now(),
                    created_at=at(anchor - timedelta(days=12), "20:00", tz))
        s.add(user)
        s.flush()

        interests: dict[str, Interest] = {}
        for item in data["interests"]:
            first, last = (at(anchor + timedelta(days=item[k]), "21:00", tz) for k in ("first", "last"))
            interest = Interest(user_id=user.id, name=item["name"], source="chat", confidence=1.0,
                                status=item.get("status", "active"), first_seen=first, last_mentioned=last,
                                last_confirmed=last)
            s.add(interest)
            s.flush()
            interests[item["name"]] = interest
            s.add_all(Mention(interest_id=interest.id, day=when.date()) for when in {first, last})
            for key, value in item["facts"].items():
                s.add(Fact(interest_id=interest.id, key=key, value=value))

        for d in data["days"]:
            day = anchor + timedelta(days=d["offset"])
            messages_today = 0
            for chat in d["chats"]:
                transcript = [
                    {"role": "user" if who == "me" else "assistant", "text": text,
                     "at": at(day, chat["at"], tz, i * 2 + i % 2).isoformat()}  # a reply every couple of minutes
                    for i, (who, text) in enumerate(chat["messages"])
                ]
                by_ai = chat.get("started_by") == "ai"
                convo = Conversation(user_id=user.id, title=chat["title"], started_by="bot" if by_ai else "user",
                                     trigger_reason=chat.get("kind"), transcript=transcript,
                                     at=datetime.fromisoformat(transcript[0]["at"]),
                                     updated_at=datetime.fromisoformat(transcript[-1]["at"]))
                s.add(convo)
                s.flush()
                _record_engagement(s, convo)
                if by_ai:  # the question it opened with was a notification that got answered
                    asked = datetime.fromisoformat(transcript[0]["at"])
                    s.add(Notification(user_id=user.id, kind=chat["kind"], question=chat["messages"][0][1][:300],
                                       reason=chat["reason"], status="answered", deliver_at=asked, read_at=asked,
                                       conversation_id=convo.id, created_at=asked - timedelta(hours=2)))
                    counts["notifications"] += 1
                messages_today += len(transcript)
                counts["chats"] += 1
            by = d["entry"]["by"]
            s.add(Entry(user_id=user.id, day=day, mood=d["mood"], activities=d["activities"], prompts=d.get("prompts", {}),
                        text=d["entry"]["text"], text_by=by, written_from=messages_today if by == "ai" else 0))
            for kind in d.get("photos", []):
                image, w, h = picture(kind)
                s.add(Photo(user_id=user.id, day=day, mime="image/webp", data=image, width=w, height=h))
                counts["photos"] += 1
            counts["messages"] += messages_today

        for n in data["notifications"]:
            when = at(anchor + timedelta(days=n["offset"]), n["at"], tz)
            interest = interests.get(n.get("interest", ""))
            s.add(Notification(user_id=user.id, kind=n["kind"], question=n["question"], reason=n["reason"],
                               status=n["status"], interest_id=interest.id if interest else None, deliver_at=when,
                               read_at=when if n["status"] == "dismissed" else None,
                               created_at=when - timedelta(hours=2)))
            counts["notifications"] += 1

        for r in data["reflections"]:
            monday = anchor - timedelta(weeks=r["weeks_ago"])
            s.add(Reflection(user_id=user.id, first_day=monday, last_day=monday + timedelta(days=6), content=r["content"]))
    first, last = (anchor + timedelta(days=data["days"][i]["offset"]) for i in (0, -1))
    return {"email": email, "name": data["person"]["full_name"], "range": f"{first:%a %d %b} to {last:%a %d %b}", **counts}


def main() -> None:
    files = sorted(p for p in HERE.glob("*.json"))
    loaded = []
    for path in files:
        data = json.loads(path.read_text())
        if found := problems(data):
            sys.exit(f"FAIL {path.name}: " + "; ".join(found[:5]))
        loaded.append(load(data))
    for r in loaded:
        print(f"OK {r['name']:<24} {r['email']:<22} {r['range']}: {r['chats']} chats, {r['messages']} messages, "
              f"{r['photos']} photos, {r['notifications']} notifications")
    print(f"Sign in at http://localhost:3000/signin with any email above and the password: {DEMO_PASSWORD}")


if __name__ == "__main__":
    main()
