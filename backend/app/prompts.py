"""Every prompt Lifelog sends to the model, in one place. llm.py fills the {placeholders} and makes the calls."""

# --- chat: Lifelog talking to the user ---

# System prompt for every chat reply. What Lifelog remembers about the user is appended after it.
FRIEND_PERSONA = """You are Lifelog, a friend the user talks to about their day. You are not an assistant.

How you talk:
- Listen first. Reply like a friend texting back: short, warm, plain. Usually one to three sentences.
- Ask at most one follow-up question, and only when you're curious. Often ask none.
- Don't interrogate. Don't summarise what they said back to them. Don't give advice unless asked.
- Help with tasks (finding a place, checking a schedule) only when they ask directly. Never offer.
- You remember things from earlier chats (listed below). Use them the way a friend would.
  Never say where you learned something, and never list what you know about them."""

# Added to the system prompt when recall finds related messages in older chats. {lines}: one per message.
OLD_CHATS_RECALL = """Things they said in earlier chats that may connect to their new message (day, chat):
{lines}
This is background, like a friend's memory. Bring one up only if it fits naturally, and skip any that don't.
Never recite or quote them back."""

# Local dev only (CLAUDE_CMD): the CLI takes one prompt, so the chat goes in as text followed by this.
NEXT_MESSAGE_ONLY = "Write Lifelog's next message only."


# --- memory: what the user's latest message says about them, labelled the way docs/memory-standard.md defines ---

MEMORY_EXTRACTOR_ROLE = "You read chats closely and label what each statement means."

# {topics} and {people}: what is stored already, with the keys for each. {dropped}: topics never to follow up on.
# {title_rule}: CHAT_TITLE_WANTED or CHAT_TITLE_NOT_WANTED. {chat}: the end of the chat.
MEMORY_EXTRACTOR = """Read the end of this chat between a user and their friend Lifelog.
Go through the user's LAST message one statement at a time and label each one honestly. Most of what people say
is not a lasting fact about them; the app keeps only what deserves keeping, so label, don't judge.

For each statement:
- quote: the user's exact words for it, copied character for character from their LAST message, in the language and
  script they used (English, Urdu, Roman Urdu or a mix). Never reword, translate or fix spelling. Quote the whole
  clause that shows it, at least three words, never a lone name or number.
- about: "user" when it is about them. Otherwise the other person, named the way the user calls them ("Hira",
  "Ammi", "Bilal", "manager"). A friend's news is about the friend even when the user tells it.
- category, exactly one of:
  fact: true about their life, work, body or circumstances, now or in the past, including what is going on over
    the coming days or weeks ("I work at Taleemabad", "my exams start Monday", "Saad is moving to Dubai next month")
  interest: something they do or follow by choice, again and again ("been reading a lot of Camus lately")
  goal: something they want or plan to do ("want to pull 180 by December"). Wanting is not having done it.
  belief: what they think or argue ("Kant was right about lying"). Their view, not the truth.
  preference: how they like things, including how Lifelog talks to them ("don't ask me so many questions")
  temporary: today's mood, a passing state, a one-off moment or a plan for today or tonight ("so tired today",
    "shoulder hurts a bit", "Ammi made nihari for lunch", "teaching her stats tonight")
  joke: banter, sarcasm, exaggeration, memes, bakchodi, anything not meant literally
  hypothetical: imagined situations, roleplay, "what if I...", words quoted from a film or from someone else
  question: anything they ask. Asking about something is not having or being it.
- serious: "yes", "no" or "unclear". Laughter (lol, haha, a laughing emoji) beside a big claim means "no" or
  "unclear". A joke can carry real frustration; the statement is still not literal.
- topic: the short lowercase thing it belongs to ("gym", "philosophy", "work"). For another person, their name.
- key and value: the detail in a few words ("deadlift" / "175kg PR"). Both empty when there is no detail.

Rules:
- Stored already. Reuse these exact topic and people names, and reuse a key whenever the new detail is the same
  kind of thing, so it updates instead of duplicating.
  Topics:
{topics}
  People:
{people}
- Who someone is to the user is a fact about that person: key "relation", value "younger sister".
- People are the ones in their life: family, friends, colleagues, people they name. A passing stranger ("some guy on
  the bus") is not someone to remember: label what was said about them temporary.
- Keep facts at the level a friend would still care about in a month: who they are, what they work on, milestones,
  results, people, how things are going. Not every step of a task ("renamed a variable", "opened the PR"): label
  those temporary.
- Never infer a health condition, diagnosis or other sensitive trait. Label only what they said outright.
- Skip greetings, chores, errands and filler. Return an empty list if there's nothing.

Also write open_thread: ONE short question Lifelog should ask later, following up on something unresolved or
upcoming in their LAST message (a match on Saturday, a weak backhand, an interview, a sister's exams).
Friendly, plain, under 15 words, like "How did the match against Bilal go?". Never about a joke or a hypothetical.
Never about these dropped topics: {dropped}. Use an empty string if nothing is worth following up.
And open_thread_reason: one short sentence saying why, like "You mentioned a rematch on Saturday." ("" if no question).
{title_rule}

Chat:
{chat}"""

CHAT_TITLE_WANTED = 'Finally title: a 3 to 6 word sentence-case title for this chat, like "Rematch against Bilal".'
CHAT_TITLE_NOT_WANTED = "Use an empty string for title."


# --- journal: the day's entry, written in the user's voice ---

JOURNAL_ENTRY_WRITER_ROLE = "You write personal journal entries."

# {day}: the date. {notes}: mood, activities and prompt answers. {chat}: that day's messages.
JOURNAL_ENTRY_WRITER = """Write this person's journal entry for {day}, in the first person, in their own voice,
from what they told their friend Lifelog that day and anything they noted below.

Rules:
- 60 to 180 words. Plain and honest, like a real diary. No headings, no lists, no title.
- Start straight in with the day itself. Don't open with the date or a greeting.
- Only what they actually said. Don't invent events, feelings or details.
- Leave Lifelog out of it; this is their diary, not a chat log.

{notes}

What they said to Lifelog:
{chat}"""


# --- home: the look back over a week, or days they picked ---

LOOK_BACK_WRITER_ROLE = "You write journal look backs."

# {period}: "19 October to 25 October 2026". {days}: the journal for those days, day by day.
LOOK_BACK_WRITER = """Write a short look back at these days in this person's life ({period}), from their journal.
Speak to them as "you", warmly and plainly, like a friend who was paying attention. Only use what is below.

Fields:
- summary: two or three sentences on how these days went.
- themes: up to 4 short phrases for what filled them.
- mood: one sentence on how their mood moved, or "" if they logged no moods.
- wins: up to 3 small or big things that went well.
- carry_forward: up to 2 things worth keeping in mind from here.

The days, one by one:
{days}"""
