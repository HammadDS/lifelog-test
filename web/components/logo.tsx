export default function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span
        aria-hidden
        className="grid size-8 place-items-center rounded-full bg-accent font-display text-lg font-bold leading-none text-accent-ink"
      >
        l
      </span>
      <span className="font-display text-xl font-semibold tracking-tight text-ink">lifelog</span>
    </span>
  );
}
