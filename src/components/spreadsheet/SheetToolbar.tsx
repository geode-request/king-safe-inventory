import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** Icon button with an instant CSS tooltip. */
export function ToolBtn({
  icon: Icon, label, onClick, disabled, active, gold, text,
}: { icon: LucideIcon; label: string; onClick?: () => void; disabled?: boolean; active?: boolean; gold?: boolean; text?: string }) {
  const base = gold
    ? 'border-gold bg-gold text-ink hover:bg-gold-light'
    : active
      ? 'border-gold/60 bg-gold/10 text-gold-light'
      : 'border-transparent text-[#d0d0d0] hover:border-line hover:bg-card hover:text-gold-light';
  return (
    <button
      type="button" aria-label={label} onClick={onClick} disabled={disabled}
      className={`group relative inline-flex h-9 items-center justify-center gap-2 rounded-md border px-2.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-transparent disabled:hover:bg-transparent disabled:hover:text-[#d0d0d0] ${base}`}
    >
      <Icon className="h-[17px] w-[17px]" />
      {text && <span className="hidden xl:inline">{text}</span>}
      <span className="pointer-events-none absolute left-1/2 top-full z-40 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded border border-line bg-black px-2 py-1 text-[11px] font-normal text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
        {label}
      </span>
    </button>
  );
}

export const Sep = () => <span className="mx-1 hidden h-6 w-px bg-line sm:block" />;

/** Toolbar button that opens a dropdown panel. */
export function MenuButton({
  icon: Icon, label, active, children, width = 'w-56',
}: { icon: LucideIcon; label: string; active?: boolean; width?: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <ToolBtn icon={Icon} label={label} active={active || open} onClick={() => setOpen((v) => !v)} text={label} />
      {open && (
        <div className={`absolute left-0 top-10 z-30 ${width} rounded-lg border border-line bg-panel p-1.5 shadow-2xl animate-pop`}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function MenuItem({ children, onClick, selected }: { children: ReactNode; onClick: () => void; selected?: boolean }) {
  return (
    <button
      type="button" onClick={onClick}
      className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-card ${selected ? 'text-gold-light' : 'text-white'}`}
    >
      {children}
    </button>
  );
}
