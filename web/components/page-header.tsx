export default function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header className="mb-8 md:mb-10">
      <h1 className="font-display text-3xl font-semibold tracking-tight md:text-4xl">{title}</h1>
      {subtitle && <p className="mt-2 max-w-[60ch] text-base leading-relaxed text-ink-soft">{subtitle}</p>}
    </header>
  );
}
