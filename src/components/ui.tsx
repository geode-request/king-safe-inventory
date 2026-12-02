import { useEffect, type ReactNode } from 'react';
import { Loader2, X, AlertTriangle, type LucideIcon } from 'lucide-react';
import { STATUS_LABEL, type StockStatus } from '../lib/types';

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-muted">
      <Loader2 className="h-4 w-4 animate-spin text-gold" />
      {label}
    </div>
  );
}

export function Modal({
  title, onClose, children, footer, width = 'max-w-lg',
}: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: string }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 pt-[8vh] backdrop-blur-sm" onMouseDown={onClose}>
      <div
        role="dialog" aria-modal="true" aria-label={title}
        className={`animate-pop w-full ${width} rounded-xl border border-line bg-panel shadow-2xl`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="font-display text-lg font-semibold text-white">{title}</h2>
          <button onClick={onClose} className="rounded p-1 text-muted hover:text-white" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <div className="px-5 py-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title, message, confirmLabel = 'Confirm', danger, busy, onConfirm, onCancel,
}: { title: string; message: ReactNode; confirmLabel?: string; danger?: boolean; busy?: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Modal
      title={title} onClose={onCancel} width="max-w-md"
      footer={
        <>
          <button className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className={danger ? 'btn-danger' : 'btn-gold'} onClick={onConfirm} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}{confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex gap-3">
        {danger && <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-bad" />}
        <div className="text-sm text-[#d0d0d0]">{message}</div>
      </div>
    </Modal>
  );
}

const STATUS_STYLE: Record<StockStatus, string> = {
  normal: 'border-ok/40 bg-ok/10 text-ok',
  low: 'border-warn/40 bg-warn/10 text-warn',
  out: 'border-bad/40 bg-bad/10 text-bad',
};
export const STATUS_DOT: Record<StockStatus, string> = { normal: 'bg-ok', low: 'bg-warn', out: 'bg-bad' };

export function StatusBadge({ status }: { status: StockStatus }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status]}`} />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function StatCard({ icon: Icon, label, value, hint, tone }: { icon: LucideIcon; label: string; value: string; hint?: string; tone?: 'warn' | 'bad' }) {
  const color = tone === 'bad' ? 'text-bad' : tone === 'warn' ? 'text-warn' : 'text-gold';
  return (
    <div className="card relative overflow-hidden p-5">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/50 to-transparent" />
      <div className="flex items-start justify-between">
        <span className="label !mb-0">{label}</span>
        <span className={`rounded-lg border border-line bg-panel p-2 ${color}`}><Icon className="h-4 w-4" /></span>
      </div>
      <div className="mt-3 font-display text-3xl font-semibold tracking-tight text-white">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <span className="rounded-full border border-line bg-panel p-3 text-gold"><Icon className="h-5 w-5" /></span>
      <p className="mt-3 font-medium text-white">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>}
    </div>
  );
}

export function Field({ label, error, children, hint }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && <p className="mt-1 text-xs text-bad">{error}</p>}
    </div>
  );
}

export function PageTitle({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl font-semibold text-white">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function ErrorBanner({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">
      <span>{text}</span>
      {onRetry && <button className="btn !py-1" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function ExportMenu({ onExport, disabled }: { onExport: (f: 'xlsx' | 'csv') => void; disabled?: boolean }) {
  return (
    <div className="flex gap-2">
      <button className="btn" disabled={disabled} onClick={() => onExport('xlsx')}>Export Excel</button>
      <button className="btn" disabled={disabled} onClick={() => onExport('csv')}>Export CSV</button>
    </div>
  );
}
