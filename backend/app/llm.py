import functools
import json
import shlex
import subprocess
import tempfile

import anthropic

from app.config import CLAUDE_CMD

MODEL = "claude-opus-5-5"
# Local dev only: CLAUDE_CMD (e.g. "npx -y @anthropic-ai/claude-code") routes calls through the Claude Code CLI on
# your own Claude login instead of an API key. config.py refuses to start production with it set.


class EmptyReply(Exception):
    pass


Unavailable = (anthropic.APIError, subprocess.SubprocessError, EmptyReply)
# Server-side fallback: if a safety classifier declines, the API re-runs the request on
# Anthropic's recommended model for that refusal category instead of returning a refusal.
FALLBACK = {"betas": ["server-side-fallback-2026-07-01"], "fallbacks": "default"}

SYSTEM = """You are Lifelog, a friend the user talks to about their day. You are not an assistant.

How you talk:
- Listen first. Reply like a friend texting back: short, warm, plain. Usually one to three sentences.
- Ask at most one follow-up question, and only when you're curious. Often ask none.
- Don't interrogate. Don't summarise what they said back to them. Don't give advice unless asked.
- Help with tasks (finding a place, checking a schedule) only when they ask directly. Never offer.
- You remember things from earlier chats (listed below). Use them the way a friend would.
  Never say where you learned something, and never list what you know about them."""

REFUSAL_REPLY = "Hmm, I'd rather leave that one. What else is going on?"

RECALL = """Things they said in earlier chats that may connect to their new message (day, chat):
{lines}
This is background, like a friend's memory. Bring one up only if it fits naturally, and skip any that don't.
Never recite or quote them back."""

EXTRACT_PROMPT = """Read the end of this chat between a user and their friend Lifelog.
List the hobbies, activities and ongoing interests the user's LAST message shows they do or care about,
with concrete facts about each (favourite player, weak shot, which club, level, schedule).

Rules:
- Only things they actually do or follow. Skip chores, one-off errands and passing mentions.
- Short lowercase names: "table tennis", not "playing table tennis".
- Known interests and the fact keys already stored for each. Reuse the exact interest name, and reuse a
  fact key whenever the new fact is the same kind of detail (so it updates instead of duplicating):
{known}
- New fact keys are short free text ("weak shot", "favourite player"). Values are short.
- Return an empty list if there's nothing.

Also write open_thread: ONE short question Lifelog should ask later, following up on something unresolved or
upcoming in their LAST message (a match on Saturday, a weak backhand, an interview).
Friendly, plain, under 15 words, like "How did the match against Bilal go?".
Never about these dropped topics: {dropped}. Use an empty string if nothing is worth following up.
And open_thread_reason: one short sentence saying why, like "You mentioned a rematch on Saturday." ("" if no question).
{title_rule}

Chat:
{chat}"""

EXTRACT_SCHEMA = {
    "type": "object",
    "properties": {
        "interests": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "facts": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {"key": {"type": "string"}, "value": {"type": "string"}},
                            "required": ["key", "value"],
                            "additionalProperties": False,
                        },
                    },
                },
                "required": ["name", "facts"],
                "additionalProperties": False,
            },
        },
        "open_thread": {"type": "string"},
        "open_thread_reason": {"type": "string"},
        "title": {"type": "string"},
    },
    "required": ["interests", "open_thread", "open_thread_reason", "title"],
    "additionalProperties": False,
}

ENTRY_PROMPT = """Write this person's journal entry for {day}, in the first person, in their own voice,
from what they told their friend Lifelog that day and anything they noted below.

Rules:
- 60 to 180 words. Plain and honest, like a real diary. No headings, no lists, no title.
- Start straight in with the day itself. Don't open with the date or a greeting.
- Only what they actually said. Don't invent events, feelings or details.
- Leave Lifelog out of it; this is their diary, not a chat log.

{notes}

What they said to Lifelog:
{chat}"""

REFLECT_PROMPT = """Write a short look back at this person's week ({week}), from their journal.
Speak to them as "you", warmly and plainly, like a friend who was paying attention. Only use what is below.

Fields:
- summary: two or three sentences on how the week went.
- themes: up to 4 short phrases for what filled the week.
- mood: one sentence on how their mood moved, or "" if they logged no moods.
- wins: up to 3 small or big things that went well.
- carry_forward: up to 2 things worth keeping in mind next week.

The week, day by day:
{days}"""

REFLECT_SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "themes": {"type": "array", "items": {"type": "string"}},
        "mood": {"type": "string"},
        "wins": {"type": "array", "items": {"type": "string"}},
        "carry_forward": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["summary", "themes", "mood", "wins", "carry_forward"],
    "additionalProperties": False,
}


@functools.cache
def client() -> anthropic.Anthropic:
    # Each call holds a server thread while it waits: give up after 60 s and one retry, not 10 minutes and two.
    return anthropic.Anthropic(timeout=60, max_retries=1)


def _text(response) -> str:
    return "".join(b.text for b in response.content if b.type == "text")


def _chat(messages: list[dict]) -> str:
    return "\n".join(f"{'User' if m['role'] == 'user' else 'Lifelog'}: {m['text']}" for m in messages)


def _cli(system: str, prompt: str, schema: dict | None = None) -> dict:
    # No tools, no user settings/hooks/MCP, neutral cwd: the CLI is only a model call here.
    cmd = [*shlex.split(CLAUDE_CMD), "-p", "--output-format", "json", "--model", MODEL, "--system-prompt", system,
           "--tools", "", "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence",
           "--disable-slash-commands"]
    if schema:
        cmd += ["--json-schema", json.dumps(schema)]
    out = subprocess.run(cmd, input=prompt, capture_output=True, text=True, timeout=180, cwd=tempfile.gettempdir())
    if out.returncode:
        raise subprocess.SubprocessError(out.stderr[-500:] or out.stdout[-500:])
    data = json.loads(out.stdout)
    if data.get("is_error"):
        raise subprocess.SubprocessError(data.get("result"))
    return data


def _write(system: str, prompt: str, effort: str) -> str:
    """One-shot text generation. Raises EmptyReply on a refusal or nothing written."""
    if CLAUDE_CMD:
        text = _cli(system, prompt)["result"].strip()
    else:
        response = client().beta.messages.create(
            model=MODEL, max_tokens=16000, system=system, messages=[{"role": "user", "content": prompt}],
            output_config={"effort": effort}, **FALLBACK,
        )
        text = "" if response.stop_reason == "refusal" else _text(response).strip()
    if not text:
        raise EmptyReply
    return text


def _structured(system: str, prompt: str, schema: dict, effort: str) -> dict | None:
    """One-shot JSON matching `schema`. None on a refusal."""
    if CLAUDE_CMD:
        return _cli(system, prompt, schema)["structured_output"]
    response = client().beta.messages.create(
        model=MODEL, max_tokens=16000, system=system, messages=[{"role": "user", "content": prompt}],
        output_config={"effort": effort, "format": {"type": "json_schema", "schema": schema}}, **FALLBACK,
    )
    return None if response.stop_reason == "refusal" else json.loads(_text(response))


def reply(profile: str, transcript: list[dict], recalled: list[dict] = ()) -> str:
    """recalled: earlier messages from recall.search, [{"day", "title", "text"}]."""
    if recalled:
        lines = "\n".join(f'- {r["day"]}, "{r["title"] or "untitled"}": {r["text"][:300]}' for r in recalled)
        profile = f"{profile}\n\n{RECALL.format(lines=lines)}"
    text = _reply(profile, transcript)
    if not text:
        raise EmptyReply  # an empty assistant turn would break every later call in this conversation
    return text


def _reply(profile: str, transcript: list[dict]) -> str:
    if CLAUDE_CMD:
        return _cli(f"{SYSTEM}\n\n{profile}", f"{_chat(transcript)}\n\nWrite Lifelog's next message only.")["result"].strip()
    response = client().beta.messages.create(
        model=MODEL,
        max_tokens=16000,
        system=[{"type": "text", "text": SYSTEM}, {"type": "text", "text": profile}],
        messages=[{"role": m["role"], "content": m["text"]} for m in transcript],
        output_config={"effort": "low"},  # chat: short replies, latency matters more than depth
        **FALLBACK,
    )
    if response.stop_reason == "refusal":
        return REFUSAL_REPLY
    return _text(response).strip()


def extract(known: dict[str, list[str]], dropped: list[str], recent: list[dict], title: bool = False) -> dict:
    """known maps interest name -> its stored fact keys. Returns {"interests": [{"name", "facts": [{"key", "value"}]}],
    "open_thread", "open_thread_reason", "title"} (title only filled in when asked for)."""
    listing = "\n".join(f"  - {name}: {', '.join(keys) or 'no facts yet'}" for name, keys in known.items()) or "  none"
    title_rule = ('Finally title: a 3 to 6 word sentence-case title for this chat, like "Rematch against Bilal".'
                  if title else 'Use an empty string for title.')
    prompt = EXTRACT_PROMPT.format(known=listing, dropped=", ".join(dropped) or "none", chat=_chat(recent),
                                   title_rule=title_rule)
    return _structured("You extract structured data.", prompt, EXTRACT_SCHEMA, "medium") or {
        "interests": [], "open_thread": "", "open_thread_reason": "", "title": "",
    }


def write_entry(day: str, notes: str, messages: list[dict]) -> str:
    prompt = ENTRY_PROMPT.format(day=day, notes=notes or "No notes.", chat=_chat(messages) or "Nothing.")
    return _write("You write personal journal entries.", prompt, "medium")


def reflect(week: str, days: str) -> dict:
    result = _structured("You write weekly journal reflections.", REFLECT_PROMPT.format(week=week, days=days),
                         REFLECT_SCHEMA, "medium")
    if result is None:
        raise EmptyReply
    return result
