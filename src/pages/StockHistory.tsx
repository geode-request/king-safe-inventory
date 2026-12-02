import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, History, RefreshCw, Search } from 'lucide-react';
import { useTransactions } from '../hooks/useTransactions';
import { downloadTable, type FileFormat } from '../lib/io';
import { fmtDateTime, fmtNum, todayISO } from '../lib/format';
import { TX_LABEL, type TxType } from '../lib/types';
import { EmptyState, ErrorBanner, ExportMenu, PageTitle, Spinner } from '../components/ui';
import { useToast } from '../context/ToastContext';

const PAGE = 50;
const TYPE_STYLE: Record<TxType, string> = {
  stock_in: 'border-ok/40 bg-ok/10 text-ok',
  stock_out: 'border-bad/40 bg-bad/10 text-bad',
  adjustment: 'border-gold/40 bg-gold/10 text-gold-light',
};

export default function StockHistory() {
  const { toast } = useToast();
  const [type, setType] = useState<TxType | 'all'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const { tx, loading, error, reload } = useTransactions({ from, to, type });

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return tx;
    return tx.filter((r) =>
      [r.product_name, r.reference_number, r.notes, r.reason, r.performed_by_name].some((v) => (v ?? '').toLowerCase().includes(t)));
  }, [tx, q]);

  useEffect(() => { setPage(0); }, [q, type, from, to]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const slice = rows.slice(cur * PAGE, (cur + 1) * PAGE);

  const doExport = (fmt: FileFormat) => {
    if (!rows.length) return toast('info', 'No transactions to export.');
    downloadTable(
      ['Product Name', 'Transaction Type', 'Previous Quantity', 'Quantity Changed', 'New Quantity', 'Reference Number', 'Reason', 'Notes', 'Performed By', 'Date and Time'],
      rows.map((r) => [r.product_name, TX_LABEL[r.transaction_type], r.previous_quantity, r.quantity_changed, r.new_quantity, r.reference_number ?? '', r.reason ?? '', r.notes ?? '', r.performed_by_name ?? '', fmtDateTime(r.created_at)]),
      `king-safe-stock-history-${todayISO()}`, fmt, 'Stock History',
    );
  };

  return (
    <div>
      <PageTitle title="Stock History" subtitle="Every stock movement, kept permanently — even for deleted products."
        actions={<><button className="btn" onClick={() => void reload()}><RefreshCw className="h-4 w-4" />Refresh</button><ExportMenu onExport={doExport} disabled={!rows.length} /></>} />

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
        <div className="relative min-w-[220px] flex-1">
          <label className="label">Search</label>
          <Search className="pointer-events-none absolute left-3 top-[34px] h-4 w-4 text-muted" />
          <input className="input pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Product, reference, notes, user…" />
        </div>
        <div>
          <label className="label">Type</label>
          <div className="flex overflow-hidden rounded-lg border border-line">
            {(['all', 'stock_in', 'stock_out', 'adjustment'] as const).map((t) => (
              <button key={t} onClick={() => setType(t)}
                className={`px-3 py-2 text-sm transition-colors ${type === t ? 'bg-gold text-ink font-semibold' : 'bg-panel text-white hover:bg-card'}`}>
                {t === 'all' ? 'All' : TX_LABEL[t]}
              </button>
            ))}
          </div>
        </div>
        <div><label className="label">From</label><input type="date" className="input" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></div>
        <div><label className="label">To</label><input type="date" className="input" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></div>
        {(from || to || q || type !== 'all') && <button className="btn" onClick={() => { setFrom(''); setTo(''); setQ(''); setType('all'); }}>Clear</button>}
      </div>

      {error && <ErrorBanner text={error} onRetry={() => void reload()} />}

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px]">
            <thead className="border-b border-line bg-panel">
              <tr>
                <th className="th">Product Name</th><th className="th">Type</th>
                <th className="th text-right">Previous</th><th className="th text-right">Changed</th><th className="th text-right">New</th>
                <th className="th">Reference</th><th className="th">Notes</th><th className="th">Performed By</th><th className="th">Date and Time</th>
              </tr>
            </thead>
            <tbody>
              {slice.map((r, i) => (
                <tr key={r.id} className={`border-b border-line/60 hover:bg-panel ${i % 2 ? 'bg-[#181818]' : ''}`}>
                  <td className="td font-medium">{r.product_name}</td>
                  <td className="td"><span className={`rounded-full border px-2.5 py-0.5 text-xs ${TYPE_STYLE[r.transaction_type]}`}>{TX_LABEL[r.transaction_type]}</span></td>
                  <td className="td text-right tabular-nums text-muted">{fmtNum(r.previous_quantity)}</td>
                  <td className={`td text-right font-semibold tabular-nums ${r.quantity_changed >= 0 ? 'text-ok' : 'text-bad'}`}>{r.quantity_changed > 0 ? '+' : ''}{fmtNum(r.quantity_changed)}</td>
                  <td className="td text-right font-semibold tabular-nums">{fmtNum(r.new_quantity)}</td>
                  <td className="td text-muted">{r.reference_number ?? '—'}</td>
                  <td className="td max-w-[260px] truncate text-muted" title={[r.reason, r.notes].filter(Boolean).join(' — ')}>{[r.reason, r.notes].filter(Boolean).join(' — ') || '—'}</td>
                  <td className="td">{r.performed_by_name ?? <span className="text-muted">Unknown</span>}</td>
                  <td className="td whitespace-nowrap text-muted">{fmtDateTime(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {loading && <div className="p-8"><Spinner label="Loading transactions…" /></div>}
        {!loading && rows.length === 0 && <EmptyState icon={History} title="No transactions found" text="Stock In, Stock Out and adjustments will appear here." />}
        <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
          <span>{fmtNum(rows.length)} transaction{rows.length === 1 ? '' : 's'}</span>
          <div className="flex items-center gap-3">
            <button className="rounded border border-line p-1 hover:border-gold disabled:opacity-30" disabled={cur === 0} onClick={() => setPage(cur - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
            <span>{cur + 1} / {pages}</span>
            <button className="rounded border border-line p-1 hover:border-gold disabled:opacity-30" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
