import functools
import json
import os
import shlex
import subprocess

import anthropic

from app import prompts
from app.config import CLAUDE_CMD

MODEL = "claude-opus-5-5"
MAX_DAY_CHARS = 20_000  # of one day's chat sent to write its entry; DAILY_LIMIT counts calls, not tokens
# Local dev only: CLAUDE_CMD (e.g. "npx -y @anthropic-ai/claude-code") routes calls through the Claude Code CLI on
# your own Claude login instead of an API key. config.py refuses to start production with it set.


class EmptyReply(Exception):
    pass


Unavailable = (anthropic.APIError, subprocess.SubprocessError, EmptyReply)
# Server-side fallback: if a safety classifier declines, the API re-runs the request on
# Anthropic's recommended model for that refusal category instead of returning a refusal.
FALLBACK = {"betas": ["server-side-fallback-2026-07-01"], "fallbacks": "default"}

REFUSAL_REPLY = "Hmm, I'd rather leave that one. What else is going on?"

CATEGORIES = ["fact", "interest", "goal", "belief", "preference", "temporary", "joke", "hypothetical", "question"]

EXTRACT_SCHEMA = {
    "type": "object",
    "properties": {
        "statements": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "quote": {"type": "string"},
                    "about": {"type": "string"},
                    "category": {"type": "string", "enum": CATEGORIES},
                    "serious": {"type": "string", "enum": ["yes", "no", "unclear"]},
                    "topic": {"type": "string"},
                    "key": {"type": "string"},
                    "value": {"type": "string"},
                },
                "required": ["quote", "about", "category", "serious", "topic", "key", "value"],
                "additionalProperties": False,
            },
        },
        "open_thread": {"type": "string"},
        "open_thread_reason": {"type": "string"},
        "title": {"type": "string"},
    },
    "required": ["statements", "open_thread", "open_thread_reason", "title"],
    "additionalProperties": False,
}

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
    # No tools, no user settings/hooks/MCP: the CLI is only a model call here. Run from home, not the shared /tmp,
    # where another local user could plant the node_modules or .npmrc that npx resolves from the cwd up.
    cmd = [*shlex.split(CLAUDE_CMD), "-p", "--output-format", "json", "--model", MODEL, "--system-prompt", system,
           "--tools", "", "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence",
           "--disable-slash-commands"]
    if schema:
        cmd += ["--json-schema", json.dumps(schema)]
    out = subprocess.run(cmd, input=prompt, capture_output=True, text=True, timeout=180, cwd=os.path.expanduser("~"))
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
        profile = f"{profile}\n\n{prompts.OLD_CHATS_RECALL.format(lines=lines)}"
    text = _reply(profile, transcript)
    if not text:
        raise EmptyReply  # an empty assistant turn would break every later call in this conversation
    return text


def _reply(profile: str, transcript: list[dict]) -> str:
    if CLAUDE_CMD:
        return _cli(f"{prompts.FRIEND_PERSONA}\n\n{profile}", f"{_chat(transcript)}\n\n{prompts.NEXT_MESSAGE_ONLY}")["result"].strip()
    response = client().beta.messages.create(
        model=MODEL,
        max_tokens=16000,
        system=[{"type": "text", "text": prompts.FRIEND_PERSONA}, {"type": "text", "text": profile}],
        messages=[{"role": m["role"], "content": m["text"]} for m in transcript],
        output_config={"effort": "low"},  # chat: short replies, latency matters more than depth
        **FALLBACK,
    )
    if response.stop_reason == "refusal":
        return REFUSAL_REPLY
    return _text(response).strip()


def extract(topics: dict[str, list[str]], people: dict[str, list[str]], dropped: list[str], recent: list[dict],
            title: bool = False) -> dict:
    """topics and people map a stored name -> its fact keys. Returns {"statements": [{"quote", "about", "category",
    "serious", "topic", "key", "value"}], "open_thread", "open_thread_reason", "title"} (title only when asked for)."""
    def listing(known: dict[str, list[str]]) -> str:
        return "\n".join(f"  - {name}: {', '.join(keys) or 'no details yet'}" for name, keys in known.items()) or "  none"
    title_rule = prompts.CHAT_TITLE_WANTED if title else prompts.CHAT_TITLE_NOT_WANTED
    prompt = prompts.MEMORY_EXTRACTOR.format(topics=listing(topics), people=listing(people),
                                             dropped=", ".join(dropped) or "none", chat=_chat(recent),
                                             title_rule=title_rule)
    return _structured(prompts.MEMORY_EXTRACTOR_ROLE, prompt, EXTRACT_SCHEMA, "medium") or {
        "statements": [], "open_thread": "", "open_thread_reason": "", "title": "",
    }


def write_entry(day: str, notes: str, messages: list[dict]) -> str:
    prompt = prompts.JOURNAL_ENTRY_WRITER.format(day=day, notes=notes or "No notes.", chat=_chat(messages)[:MAX_DAY_CHARS] or "Nothing.")
    return _write(prompts.JOURNAL_ENTRY_WRITER_ROLE, prompt, "medium")


def reflect(period: str, days: str) -> dict:
    prompt = prompts.LOOK_BACK_WRITER.format(period=period, days=days)
    result = _structured(prompts.LOOK_BACK_WRITER_ROLE, prompt, REFLECT_SCHEMA, "medium")
    if result is None:
        raise EmptyReply
    return result
