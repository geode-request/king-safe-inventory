import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { useProducts } from '../context/ProductsContext';
import { usePrefs } from '../context/PrefsContext';
import { useToast } from '../context/ToastContext';
import { useTransactions } from '../hooks/useTransactions';
import { downloadTable, type FileFormat } from '../lib/io';
import { daysAgoISO, fmtDateTime, fmtNum, todayISO } from '../lib/format';
import { STATUS_LABEL, stockStatus, TX_LABEL, type StockTx } from '../lib/types';
import { EmptyState, ErrorBanner, ExportMenu, PageTitle, Spinner } from '../components/ui';

type Cell = string | number;
interface Col { label: string; right?: boolean }
interface Built { cols: Col[]; rows: Cell[][]; totals?: Cell[]; note?: string }

const REPORTS = [
  { id: 'current', label: 'Current Inventory', dated: false },
  { id: 'low', label: 'Low Stock', dated: false },
  { id: 'out', label: 'Out of Stock', dated: false },
  { id: 'in', label: 'Stock In', dated: true },
  { id: 'outtx', label: 'Stock Out', dated: true },
  { id: 'valuation', label: 'Inventory Valuation', dated: false },
  { id: 'movement', label: 'Stock Movement', dated: true },
] as const;
type ReportId = (typeof REPORTS)[number]['id'];

export default function Reports() {
  const { products, loading: pLoading, error: pError, refresh } = useProducts();
  const { money } = usePrefs();
  const { toast } = useToast();
  const [id, setId] = useState<ReportId>('current');
  const [from, setFrom] = useState(daysAgoISO(29));
  const [to, setTo] = useState(todayISO());
  const def = REPORTS.find((r) => r.id === id)!;
  const { tx, loading: tLoading, error: tError, reload } = useTransactions({ from, to });

  const totals = useMemo(() => {
    let value = 0, sales = 0;
    for (const p of products) { value += p.quantity * p.cost_price; sales += p.quantity * p.selling_price; }
    return { value, sales, profit: sales - value };
  }, [products]);

  const built: Built = useMemo(() => {
    const m = money;
    const txRows = (type: StockTx['transaction_type']) =>
      tx.filter((t) => t.transaction_type === type).map((t) => [
        fmtDateTime(t.created_at), t.product_name, Math.abs(t.quantity_changed), t.previous_quantity, t.new_quantity,
        t.reference_number ?? '', t.reason ?? '', t.notes ?? '', t.performed_by_name ?? '',
      ] as Cell[]);
    const txCols: Col[] = [
      { label: 'Date and Time' }, { label: 'Product Name' }, { label: 'Quantity', right: true }, { label: 'Previous', right: true },
      { label: 'New', right: true }, { label: 'Reference' }, { label: 'Reason' }, { label: 'Notes' }, { label: 'Performed By' },
    ];
    switch (id) {
      case 'current':
        return {
          cols: [{ label: 'Product Name' }, { label: 'Quantity', right: true }, { label: 'Unit' }, { label: 'Cost Price', right: true }, { label: 'Selling Price', right: true }, { label: 'Minimum Stock', right: true }, { label: 'Status' }, { label: 'Last Updated' }],
          rows: products.map((p) => [p.product_name, p.quantity, p.unit, p.cost_price, p.selling_price, p.minimum_stock, STATUS_LABEL[stockStatus(p)], fmtDateTime(p.updated_at)]),
        };
      case 'low':
      case 'out': {
        const want = id === 'low' ? 'low' : 'out';
        const list = products.filter((p) => stockStatus(p) === want);
        return {
          cols: [{ label: 'Product Name' }, { label: 'Quantity', right: true }, { label: 'Unit' }, { label: 'Minimum Stock', right: true }, { label: 'Shortfall', right: true }, { label: 'Cost Price', right: true }],
          rows: list.map((p) => [p.product_name, p.quantity, p.unit, p.minimum_stock, Math.max(0, p.minimum_stock - p.quantity), p.cost_price]),
        };
      }
      case 'in': {
        const rows = txRows('stock_in');
        return { cols: txCols, rows, totals: ['Total', '', rows.reduce((s, r) => s + (r[2] as number), 0), '', '', '', '', '', ''] };
      }
      case 'outtx': {
        const rows = txRows('stock_out');
        return { cols: txCols, rows, totals: ['Total', '', rows.reduce((s, r) => s + (r[2] as number), 0), '', '', '', '', '', ''] };
      }
      case 'valuation': {
        const rows = products.map((p) => [
          p.product_name, p.quantity, p.unit, p.cost_price, p.selling_price,
          round2(p.quantity * p.cost_price), round2(p.quantity * p.selling_price), round2(p.quantity * (p.selling_price - p.cost_price)),
        ] as Cell[]);
        return {
          cols: [{ label: 'Product Name' }, { label: 'Quantity', right: true }, { label: 'Unit' }, { label: 'Cost Price', right: true }, { label: 'Selling Price', right: true }, { label: 'Inventory Value', right: true }, { label: 'Potential Sales', right: true }, { label: 'Potential Gross Profit', right: true }],
          rows,
          totals: ['Total', rows.reduce((s, r) => s + (r[1] as number), 0), '', '', '', round2(totals.value), round2(totals.sales), round2(totals.profit)],
          note: 'Inventory Value = Quantity × Cost Price · Potential Sales = Quantity × Selling Price · Gross Profit = Quantity × (Selling − Cost)',
        };
      }
      case 'movement': {
        const agg = new Map<string, { inn: number; out: number; adj: number; n: number }>();
        for (const t of tx) {
          const a = agg.get(t.product_name) ?? { inn: 0, out: 0, adj: 0, n: 0 };
          if (t.transaction_type === 'stock_in') a.inn += t.quantity_changed;
          else if (t.transaction_type === 'stock_out') a.out += -t.quantity_changed;
          else a.adj += t.quantity_changed;
          a.n++;
          agg.set(t.product_name, a);
        }
        const cur = new Map(products.map((p) => [p.product_name, p.quantity]));
        const rows = [...agg.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, a]) => [
          name, a.inn, a.out, a.adj, a.inn - a.out + a.adj, cur.has(name) ? (cur.get(name) as number) : 'Deleted', a.n,
        ] as Cell[]);
        return {
          cols: [{ label: 'Product Name' }, { label: 'Stock In', right: true }, { label: 'Stock Out', right: true }, { label: 'Adjustments', right: true }, { label: 'Net Change', right: true }, { label: 'Current Quantity', right: true }, { label: 'Transactions', right: true }],
          rows,
          totals: ['Total', rows.reduce((s, r) => s + (r[1] as number), 0), rows.reduce((s, r) => s + (r[2] as number), 0), rows.reduce((s, r) => s + (r[3] as number), 0), rows.reduce((s, r) => s + (r[4] as number), 0), '', rows.reduce((s, r) => s + (r[6] as number), 0)],
        };
      }
    }
  }, [id, products, tx, totals, money]);

  // Format money columns for display only; export keeps raw numbers.
  const moneyCols = new Set(['Cost Price', 'Selling Price', 'Inventory Value', 'Potential Sales', 'Potential Gross Profit']);
  const show = (col: Col, v: Cell) => (typeof v === 'number' ? (moneyCols.has(col.label) ? money(v) : fmtNum(v)) : v);

  const doExport = (fmt: FileFormat) => {
    if (!built.rows.length) return toast('info', 'This report has no rows to export.');
    const rows = built.totals ? [...built.rows, built.totals] : built.rows;
    downloadTable(built.cols.map((c) => c.label), rows, `king-safe-${def.label.toLowerCase().replace(/\s+/g, '-')}-report-${todayISO()}`, fmt, def.label);
  };

  const loading = pLoading || (def.dated && tLoading);
  const err = pError || (def.dated ? tError : null);

  return (
    <div>
      <PageTitle title="Reports" subtitle="Generate, review, and export inventory reports." actions={<ExportMenu onExport={doExport} disabled={!built.rows.length} />} />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Metric label="Total Inventory Value" formula="Quantity × Cost Price" value={money(totals.value)} />
        <Metric label="Potential Sales Value" formula="Quantity × Selling Price" value={money(totals.sales)} />
        <Metric label="Potential Gross Profit" formula="Quantity × (Selling − Cost)" value={money(totals.profit)} tone={totals.profit < 0 ? 'bad' : undefined} />
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {REPORTS.map((r) => (
          <button key={r.id} onClick={() => setId(r.id)}
            className={`rounded-lg border px-3.5 py-2 text-sm transition-colors ${id === r.id ? 'border-gold bg-gold/10 font-semibold text-gold-light' : 'border-line bg-card text-white hover:border-gold/50'}`}>
            {r.label}
          </button>
        ))}
      </div>

      {def.dated && (
        <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
          <div><label className="label">From</label><input type="date" className="input" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label className="label">To</label><input type="date" className="input" value={to} min={from} max={todayISO()} onChange={(e) => setTo(e.target.value)} /></div>
          <div className="flex gap-2">
            {[7, 30, 90].map((d) => <button key={d} className="btn" onClick={() => { setFrom(daysAgoISO(d - 1)); setTo(todayISO()); }}>Last {d} days</button>)}
          </div>
        </div>
      )}

      {err && <ErrorBanner text={err} onRetry={() => { void refresh(); void reload(); }} />}
      {built.note && <p className="mb-3 text-xs text-muted">{built.note}</p>}

      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h3 className="panel-title">{def.label} Report</h3>
          <span className="text-xs text-muted">{fmtNum(built.rows.length)} row{built.rows.length === 1 ? '' : 's'}{def.dated ? ` · ${from} to ${to}` : ' · as of now'}</span>
        </div>
        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full min-w-[760px]">
            <thead className="sticky top-0 border-b border-line bg-panel">
              <tr>{built.cols.map((c) => <th key={c.label} className={`th ${c.right ? 'text-right' : ''}`}>{c.label}</th>)}</tr>
            </thead>
            <tbody>
              {built.rows.slice(0, 1000).map((r, i) => (
                <tr key={i} className={`border-b border-line/60 hover:bg-panel ${i % 2 ? 'bg-[#181818]' : ''}`}>
                  {r.map((v, j) => <td key={j} className={`td ${built.cols[j].right ? 'text-right tabular-nums' : ''}`}>{show(built.cols[j], v)}</td>)}
                </tr>
              ))}
              {built.totals && built.rows.length > 0 && (
                <tr className="sticky bottom-0 border-t border-gold/40 bg-panel font-semibold text-gold-light">
                  {built.totals.map((v, j) => <td key={j} className={`td ${built.cols[j].right ? 'text-right tabular-nums' : ''}`}>{show(built.cols[j], v)}</td>)}
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {loading && <div className="p-8"><Spinner label="Loading report…" /></div>}
        {!loading && built.rows.length === 0 && <EmptyState icon={BarChart3} title="Nothing to report" text="No records match this report and date range." />}
        {built.rows.length > 1000 && <p className="border-t border-line px-5 py-2 text-xs text-muted">Showing the first 1,000 rows. Exports include every row.</p>}
      </div>
    </div>
  );
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function Metric({ label, formula, value, tone }: { label: string; formula: string; value: string; tone?: 'bad' }) {
  return (
    <div className="card relative overflow-hidden p-5">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/50 to-transparent" />
      <div className="label !mb-1">{label}</div>
      <div className={`font-display text-2xl font-semibold ${tone === 'bad' ? 'text-bad' : 'text-gold-light'}`}>{value}</div>
      <div className="mt-1 text-xs text-muted">{formula}</div>
    </div>
  );
}
