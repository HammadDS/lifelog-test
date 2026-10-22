"""Measure the memory extractor against docs/memory-standard.md, on the real model, with the same keep rules the app
uses. Each case in memory_cases.json says what must be kept (and about whom) and what must never be kept.

    CLAUDE_CMD="npx -y @anthropic-ai/claude-code" uv run python -m evals.memory     (or ANTHROPIC_API_KEY)
"""
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from app import llm
from app.main import KEPT, _literal_and_theirs

CASES = json.loads((Path(__file__).parent / "memory_cases.json").read_text())


def kept(message: str) -> list[dict]:
    recent = [{"role": "user", "text": message, "at": "x"}]
    found = llm.extract({}, {}, [], recent)["statements"]
    return [s for s in found if _literal_and_theirs(s, recent) and s["category"] in KEPT]


def text(s: dict) -> str:
    return f'{s["quote"]} {s["key"]} {s["value"]}'.lower()


def check(case: dict, memories: list[dict]) -> list[str]:
    misses = []
    for want in case["keep"]:
        if not any(want["has"] in text(m) and m["about"].lower() == want["about"].lower()
                   and m["category"] == want.get("category", m["category"]) for m in memories):
            misses.append(f"missing: {want}")
    misses += [f"kept a non-literal or off-limits thing: {w!r}" for w in case["never"]
               if any(w in text(m) for m in memories)]
    misses += [f"pinned on the user: {w!r}" for w in case.get("not_about_user", [])
               if any(w in text(m) and m["about"].lower() == "user" for m in memories)]
    return misses


def main() -> None:
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(lambda c: kept(c["message"]), CASES))
    failed = 0
    for case, memories in zip(CASES, results):
        misses = check(case, memories)
        failed += bool(misses)
        print(f'{"FAIL" if misses else "OK  "} {case["message"][:70]}')
        for m in misses:
            print(f"       {m}")
        for m in memories:
            print(f'       kept: {m["about"]} / {m["topic"]} / {m["key"]}: {m["value"]} ({m["category"]})')
    wrong_person = sum(any("pinned" in m for m in check(c, r)) for c, r in zip(CASES, results))
    print(f"\n{len(CASES) - failed}/{len(CASES)} cases OK. Pinned on the wrong person: {wrong_person}.")


if __name__ == "__main__":
    main()
