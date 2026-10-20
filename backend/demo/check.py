"""Check a demo person file against the fixture format. Run: uv run python -m demo.check demo/<name>.json

Format (offsets are days from the anchor Monday: 0 is that Monday, -11 the Thursday before last):
{
  "person": {"name", "full_name", "email", "timezone"},
  "interests": [{"name", "first", "last", "status"?: "active"|"dropped", "facts": {key: value}}],
  "days": [{"offset", "mood": 1-5, "activities": [...], "prompts"?: {...}, "photos"?: [kind],
            "entry": {"by": "ai"|"user", "text"},
            "chats": [{"at": "HH:MM", "title", "messages": [["me"|"ai", text], ...],
                       "started_by"?: "ai", "kind"?, "reason"?}]}],
  "notifications": [{"offset", "at", "kind", "question", "reason", "status": "pending"|"dismissed", "interest"?}],
  "reflections": [{"weeks_ago", "content": {"summary", "themes", "mood", "wins", "carry_forward"}}]
}
"""

import json
import re
import sys

PHOTO_KINDS = {"bread", "park", "fabric", "sourdough", "books", "gym", "desk", "sky", "food", "coffee"}
KINDS = {"follow_up", "decay_check", "quiet"}
PROMPT_KEYS = {"grateful", "great", "kind", "good", "better"}
TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def problems(data: dict) -> list[str]:
    out = []
    say = out.append
    p = data.get("person", {})
    for key in ("name", "full_name", "email", "timezone"):
        if not p.get(key):
            say(f"person.{key} missing")
    if not str(p.get("email", "")).endswith("@lifelog.dev"):
        say("person.email must end with @lifelog.dev")

    interests = data.get("interests", [])
    names = {i.get("name") for i in interests}
    if not 5 <= len(interests) <= 9:
        say(f"interests: {len(interests)}, want 5 to 9")
    if not any(i.get("status") == "dropped" for i in interests):
        say("interests: none dropped, want at least one")
    for i in interests:
        if i.get("name") != str(i.get("name", "")).lower():
            say(f"interest {i.get('name')!r}: names are lowercase")
        if not (-11 <= i.get("first", 99) <= i.get("last", -99) <= 0):
            say(f"interest {i.get('name')!r}: need -11 <= first <= last <= 0")
        if not i.get("facts"):
            say(f"interest {i.get('name')!r}: no facts")

    days = data.get("days", [])
    if sorted(d.get("offset") for d in days) != list(range(-11, 1)):
        say("days: need exactly one day for each offset -11..0")
    photos = 0
    ai_started = 0
    for d in days:
        where = f"day {d.get('offset')}"
        if d.get("mood") not in (1, 2, 3, 4, 5):
            say(f"{where}: mood must be 1-5")
        acts = d.get("activities", [])
        if not 2 <= len(acts) <= 6 or any(a != a.lower() for a in acts):
            say(f"{where}: 2-6 lowercase activities")
        if set(d.get("prompts", {})) - PROMPT_KEYS:
            say(f"{where}: unknown prompt keys {set(d['prompts']) - PROMPT_KEYS}")
        for kind in d.get("photos", []):
            photos += 1
            if kind not in PHOTO_KINDS:
                say(f"{where}: photo kind {kind!r} not in {sorted(PHOTO_KINDS)}")
        entry = d.get("entry", {})
        if entry.get("by") not in ("ai", "user") or len(entry.get("text", "").split()) < 40:
            say(f"{where}: entry needs by ai|user and 40+ words")
        chats = d.get("chats", [])
        if not 2 <= len(chats) <= 4:
            say(f"{where}: {len(chats)} chats, want 2 to 4")
        times = [c.get("at", "") for c in chats]
        if times != sorted(times) or not all(TIME.match(t) for t in times):
            say(f"{where}: chat times must be HH:MM and in order")
        for c in chats:
            cw = f"{where} chat {c.get('at')}"
            msgs = c.get("messages", [])
            if not c.get("title") or len(c["title"].split()) > 7:
                say(f"{cw}: title of 1-7 words needed")
            first = "ai" if c.get("started_by") == "ai" else "me"
            if c.get("started_by") == "ai":
                ai_started += 1
                if c.get("kind") not in KINDS or not c.get("reason"):
                    say(f"{cw}: ai-started chats need kind in {sorted(KINDS)} and a reason")
            if len(msgs) < 2:
                say(f"{cw}: at least 2 messages")
            for n, m in enumerate(msgs):
                want = (first if n % 2 == 0 else ("me" if first == "ai" else "ai"))
                if not isinstance(m, list) or len(m) != 2 or m[0] != want or not m[1].strip():
                    say(f"{cw}: message {n} should be [{want!r}, text]")
                    break
            if msgs and msgs[-1][0] != "ai":
                say(f"{cw}: the last message must be from ai")
            text = " ".join(m[1] for m in msgs if isinstance(m, list) and len(m) == 2)
            if "—" in text or "–" in text:
                say(f"{cw}: no em or en dashes")
    if not 4 <= photos <= 7:
        say(f"photos: {photos} in total, want 4 to 7")
    if not 2 <= ai_started <= 5:
        say(f"ai-started chats: {ai_started}, want 2 to 5")

    notes = data.get("notifications", [])
    if not 3 <= len(notes) <= 6:
        say(f"notifications: {len(notes)}, want 3 to 6")
    if sum(1 for n in notes if n.get("status") == "pending" and n.get("offset", -99) >= -1) < 2:
        say("notifications: want at least 2 pending on offset -1 or 0")
    for n in notes:
        if n.get("kind") not in KINDS or n.get("status") not in ("pending", "dismissed") or not n.get("question") \
                or not n.get("reason") or not TIME.match(n.get("at", "")) or not -11 <= n.get("offset", 99) <= 0:
            say(f"notification {n.get('question')!r}: needs kind, status pending|dismissed, question, reason, at, offset")
        if n.get("kind") == "decay_check" and n.get("interest") not in names:
            say(f"notification {n.get('question')!r}: decay_check needs an interest from the list")

    refl = data.get("reflections", [])
    if not refl or any(set(r.get("content", {})) != {"summary", "themes", "mood", "wins", "carry_forward"} for r in refl):
        say("reflections: at least one, each content with summary, themes, mood, wins, carry_forward")
    return out


if __name__ == "__main__":
    found = problems(json.load(open(sys.argv[1])))
    print("\n".join(found) if found else "OK")
    sys.exit(1 if found else 0)
