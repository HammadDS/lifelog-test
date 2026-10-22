# Memory standard (mem-1.0)

How Lifelog decides what a chat says about a person, and what it keeps. Every rule below is enforced in code or
checked by a test, and each one names where.

## Three layers, never mixed

```
1. Evidence        what the user actually said                 the quote, word for word
2. Interpretation  what it means                               category, who it is about, serious or not
3. Memory          what is worth keeping, and how established  the code decides, counted from days
```

The model does layer 2 for one message at a time (`MEMORY_EXTRACTOR` in `backend/app/prompts.py`). It never decides
how established something is: it only ever sees the end of one chat. The code does layer 3 (`learn` and `_remember`
in `backend/app/main.py`). The user overrides both, from the Memory page.

## Categories

| Category | Means | Goes to | Used by |
|---|---|---|---|
| fact | true about their life, now or in the past | the person | Memory page, chat context, graph |
| interest | something they do or follow by choice | the person | graph, follow-up and decay questions |
| goal | something they want or plan | the person, labelled `goal` | chat context says it's a wish, not a done deal |
| belief | what they think or argue | the person, labelled `belief` | chat context says it's their view, not the truth |
| preference | how they like things, incl. how Lifelog talks | the person, labelled `preference` | chat context |
| temporary | today's mood, a passing state, a one-off plan | the day only | the day's chat and journal entry |
| joke | banter, sarcasm, exaggeration, bakchodi | nowhere | |
| hypothetical | what-ifs, roleplay, quoted words | nowhere | |
| question | anything they ask | nowhere (counts a day for a known topic) | |

Anything about another person goes to that person's own entry (`kind = "person"`), never to the user.

## Rules

1. **No memory without the user's own words.** Every kept detail stores a quote that appears in one of the user's
   messages (ignoring case, spacing and curly quotes), at least three words long: "Saad." proves nothing on its own.
   Lifelog's own words never count.
   `_said`; test `test_a_memory_needs_the_users_own_words`.
2. **Only literal statements say anything.** `serious` must be `yes`; jokes and hypotheticals are dropped whatever
   they claim. Unclear means dropped: if it was serious, it will come up again.
   `_literal_and_theirs`; test `test_only_serious_lasting_statements_are_kept`.
3. **Only the kept categories become memory.** fact, interest, goal, belief, preference (`KEPT`). A question or a
   passing mood about a known topic counts the day it came up, and never starts a new topic.
   test `test_questions_and_moods_count_a_day_for_a_known_topic`.
4. **Other people are not the user.** A statement about someone else is stored under that person, matched whatever
   the case of the name. Who they are to the user is their `relation` fact. People get no "how's it going" decay
   checks. tests `test_other_people_get_their_own_place`, `test_people_get_no_decay_checks`.
5. **Never overwrite, keep history.** A new value for the same detail ends the old row (`valid_to`) and adds a new
   one, so "was 170kg until 22 Oct" survives. A user's edit is a correction, not a change: it fixes the row in place
   and drops the quote, since the words are no longer theirs. test `test_a_new_value_keeps_the_old_one_as_history`,
   `test_edit_and_forget_memory`.
6. **Strength is counted, not judged.** From the days something came up in chats (`mentions`):
   - under 3 separate days: **mentioned**
   - 3 or more days: **recurring**
   - 3 or more days spread over at least 14: **established**

   `_strength`; test `test_strength_is_counted_from_days`.
7. **Dropped stays dropped.** Once the user says they stopped, nothing brings it back but the user.
8. **Worth keeping in a month, or it belongs to the day.** Milestones, results, ongoing work at the level of the
   project, people in their life. Not each step of a task, and not passing strangers. Checked by the test set.
9. **No inferred sensitive traits.** The model labels only what was said outright; it never infers a condition,
   diagnosis or trait from what someone asks about or how they feel. Checked by the test set below.
10. **Goals, beliefs and preferences are labelled when Lifelog reads its memory**, so a wish isn't treated as done and
   a view isn't treated as fact (`_profile`).

## Measuring it

`backend/evals/memory_cases.json` holds labelled messages in English and Roman Urdu: what must be kept, about whom,
and what must never be kept. `make eval-memory` runs them on the real model through the same rules.

| Target | Bar |
|---|---|
| Details pinned on the wrong person | 0 |
| Cases fully right | 20 of 22 or better |

Grow the set whenever a real chat produces a wrong memory: add the message, then fix the prompt until it passes.

## Changing the standard

Bump the version at the top, change the prompt or the rules, add test cases for the change, and run
`make eval-memory`. `make rebuild-memory EMAIL=...` re-reads one person's chats under the new rules (local dev only:
it replaces their memory, including their own edits).
