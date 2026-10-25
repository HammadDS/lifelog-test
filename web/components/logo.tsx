export default function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span
        aria-hidden
        className="grid size-8 place-items-center rounded-[9px] bg-accent text-lg font-bold leading-none text-accent-ink shadow-[inset_0_0.5px_0_rgb(255_255_255/0.35)]"
      >
        l
      </span>
      <span className="text-title-3 font-semibold text-ink">lifelog</span>
    </span>
  );
}
