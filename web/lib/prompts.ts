// One journaling prompt per day, the same for everyone on a given date.
const PROMPTS = [
  "What went better than you expected today?",
  "Who made your week a little easier?",
  "What has been taking up space in your head lately?",
  "What are you looking forward to, even a little?",
  "What did you do today just for yourself?",
  "What would you like to stop worrying about?",
  "What made you laugh recently?",
  "What's a small win you haven't told anyone about?",
  "What drained you today, and what gave you energy back?",
  "What would make tomorrow a good day?",
  "What did you learn this week?",
  "When did you feel most like yourself today?",
  "Is there a conversation you keep replaying?",
  "What are you proud of that nobody saw?",
  "What's one thing you'd do differently this week?",
  "What are you grateful for that you usually overlook?",
  "What's something you've been putting off, and why?",
  "Who do you want to spend more time with?",
  "What does a good weekend look like for you right now?",
  "What's been surprisingly hard lately?",
  "What would you tell yourself from a year ago?",
];

/** `day` is "YYYY-MM-DD". */
export function promptFor(day: string) {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  return PROMPTS[((n % PROMPTS.length) + PROMPTS.length) % PROMPTS.length];
}
