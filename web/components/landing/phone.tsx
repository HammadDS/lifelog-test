// A product shot, the way Apple shows an app: the screen inside an iPhone-like frame (black bezel, concentric
// screen corners, the Dynamic Island). Size it with a width class; the height follows the phone's proportions.
export default function Phone({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`aspect-[9/19.5] shrink-0 rounded-[52px] bg-black p-2 shadow-float dark:bg-raised ring-1 ring-line ${className}`}>
      <div className="relative h-full overflow-hidden rounded-[44px] bg-surface text-left">
        <span aria-hidden className="absolute left-1/2 top-2.5 z-10 h-6.5 w-22 -translate-x-1/2 rounded-full bg-black" />
        {children}
      </div>
    </div>
  );
}
