// Loading placeholders shaped like the content they stand in for.

const block = "rounded-[24px] bg-sunken motion-safe:animate-pulse";

export function ChatSkeleton() {
  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col gap-3 px-5 pt-24" aria-label="Loading chat">
      <div className={`${block} h-12 w-2/3 self-end`} />
      <div className={`${block} h-16 w-3/4`} />
      <div className={`${block} h-10 w-1/2 self-end`} />
    </div>
  );
}

export function MemorySkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Loading memory">
      {[44, 56, 36].map((h) => (
        <div key={h} className={block} style={{ height: `${h * 4}px` }} />
      ))}
    </div>
  );
}

export function FormSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading settings">
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-2">
          <div className="h-4 w-40 rounded-full bg-sunken motion-safe:animate-pulse" />
          <div className="h-11 rounded-[14px] bg-sunken motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  );
}
