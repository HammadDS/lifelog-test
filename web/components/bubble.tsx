// Chat bubble. The small corner points at the speaker; it is the one exception to the 24px surface radius.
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
      className={`max-w-[85%] whitespace-pre-wrap break-words rounded-[24px] px-4 py-2.5 text-[15px] leading-relaxed sm:max-w-[75%] ${
        mine ? "self-end rounded-br-md bg-accent text-accent-ink" : "self-start rounded-bl-md bg-raised text-ink ring-1 ring-line"
      }`}
    >
      {children}
    </div>
  );
}
