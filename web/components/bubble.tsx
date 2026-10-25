// Chat bubble, iMessage style: the user's in the tint, Lifelog's in the grey fill. The small corner is the tail and
// points at the speaker; a run of bubbles from one speaker can round it off (see chat/parts.tsx).
export default function Bubble({
  role,
  children,
  title,
}: {
  role: "user" | "assistant";
  children: React.ReactNode;
  title?: string;
}) {
  const mine = role === "user";
  return (
    <div
      title={title}
      className={`max-w-[75%] whitespace-pre-wrap break-words rounded-[20px] px-3.5 py-2 text-body ${
        mine ? "self-end rounded-br-md bg-accent text-accent-ink" : "self-start rounded-bl-md bg-sunken text-ink"
      }`}
    >
      {children}
    </div>
  );
}
