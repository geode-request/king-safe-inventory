import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, PackageMinus, PackagePlus, Search } from 'lucide-react';
import { supabase, friendlyError } from '../lib/supabase';
import { useProducts } from '../context/ProductsContext';
import { useToast } from '../context/ToastContext';
import { stockStatus, type StockTx } from '../lib/types';
import { fmtDateTime, fmtNum, todayISO } from '../lib/format';
import { Field, PageTitle, StatusBadge } from './ui';

const OUT_REASONS = ['Sale', 'Damaged', 'Expired', 'Lost / missing', 'Internal use', 'Returned to supplier', 'Sample / demo'];

export default function StockForm({ mode }: { mode: 'stock_in' | 'stock_out' }) {
  const isIn = mode === 'stock_in';
  const { products, refresh } = useProducts();
  const { toast } = useToast();

  const [productId, setProductId] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [ref, setRef] = useState('');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(todayISO());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const [done, setDone] = useState<StockTx | null>(null);
  const [recent, setRecent] = useState<StockTx[]>([]);
  // One key per form submission attempt: replays of the same attempt can never double-post.
  const idemKey = useRef(crypto.randomUUID());
  const boxRef = useRef<HTMLDivElement>(null);

  const product = products.find((p) => p.id === productId);
  const matches = useMemo(() => {
    const t = query.trim().toLowerCase();
    return products.filter((p) => !t || p.product_name.toLowerCase().includes(t)).slice(0, 40);
  }, [products, query]);

  const loadRecent = useCallback(async () => {
    const { data } = await supabase.from('stock_transactions').select('*').eq('transaction_type', mode)
      .order('created_at', { ascending: false }).limit(6);
    setRecent((data ?? []) as StockTx[]);
  }, [mode]);
  useEffect(() => { void loadRecent(); }, [loadRecent]);

  useEffect(() => {
    const h = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const reset = () => {
    setProductId(''); setQuery(''); setQty(''); setReason(''); setRef(''); setNotes(''); setDate(todayISO());
    setErrors({}); setServerError(''); setDone(null);
    idemKey.current = crypto.randomUUID();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const errs: Record<string, string> = {};
    const n = Number(qty);
    if (!product) errs.product = 'Select a product';
    if (qty.trim() === '' || !Number.isInteger(n) || n <= 0) errs.qty = 'Enter a whole number greater than 0';
    else if (!isIn && product && n > product.quantity) errs.qty = `Only ${fmtNum(product.quantity)} ${product.unit} in stock`;
    if (!isIn && !reason.trim()) errs.reason = 'A reason is required';
    if (!date) errs.date = 'Select a date';
    else if (date > todayISO()) errs.date = 'Date cannot be in the future';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setBusy(true); setServerError('');
    const { data, error } = await supabase.rpc('record_stock_transaction', {
      p_product_id: productId, p_type: mode, p_quantity: n,
      p_reference: ref.trim() || null, p_reason: isIn ? null : reason.trim(), p_notes: notes.trim() || null,
      p_date: date, p_idempotency_key: idemKey.current,
    });
    setBusy(false);
    if (error) {
      setServerError(friendlyError(error));
      toast('error', friendlyError(error));
      void refresh(); // stock may have changed under us
      return;
    }
    const tx = data as StockTx;
    setDone(tx);
    toast('success', `${isIn ? 'Stock In' : 'Stock Out'} recorded: ${fmtNum(n)} × ${tx.product_name}.`);
    void refresh();
    void loadRecent();
  };

  const Icon = isIn ? PackagePlus : PackageMinus;
  const Reasons = (
    <datalist id="out-reasons">{OUT_REASONS.map((r) => <option key={r} value={r} />)}</datalist>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <PageTitle
        title={isIn ? 'Stock In' : 'Stock Out'}
        subtitle={isIn ? 'Record incoming stock. The product quantity increases automatically.' : 'Record outgoing stock. Quantities can never go below zero.'}
      />
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="card lg:col-span-3">
          {done ? (
            <div className="flex flex-col items-center px-6 py-12 text-center animate-fade-in">
              <CheckCircle2 className="h-12 w-12 text-ok" />
              <h2 className="mt-4 font-display text-xl">Transaction recorded</h2>
              <p className="mt-2 text-sm text-muted">
                <span className="text-white">{done.product_name}</span>: {fmtNum(done.previous_quantity)} → <span className="font-semibold text-gold-light">{fmtNum(done.new_quantity)}</span>
                {' '}({done.quantity_changed > 0 ? '+' : ''}{fmtNum(done.quantity_changed)})
              </p>
              <button className="btn-gold mt-6" onClick={reset}>Record another</button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-5 p-6" noValidate>
              <div ref={boxRef} className="relative">
                <Field label="Product" error={errors.product}>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
                    <input
                      className="input pl-9" placeholder="Search and select a product…" value={query}
                      onFocus={() => setOpen(true)}
                      onChange={(e) => { setQuery(e.target.value); setOpen(true); if (productId) setProductId(''); }}
                    />
                  </div>
                </Field>
                {open && (
                  <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-line bg-panel shadow-2xl">
                    {matches.length === 0 && <p className="px-4 py-3 text-sm text-muted">No matching products.</p>}
                    {matches.map((p) => (
                      <button
                        type="button" key={p.id}
                        onClick={() => { setProductId(p.id); setQuery(p.product_name); setOpen(false); }}
                        className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-card"
                      >
                        <span className="truncate">{p.product_name}</span>
                        <span className="shrink-0 text-xs text-muted">{fmtNum(p.quantity)} {p.unit}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {product && (
                <div className="flex items-center justify-between rounded-lg border border-gold/25 bg-gold/5 px-4 py-3 text-sm">
                  <span>Current stock: <b className="text-gold-light">{fmtNum(product.quantity)} {product.unit}</b></span>
                  <StatusBadge status={stockStatus(product)} />
                </div>
              )}

              <div className="grid gap-5 sm:grid-cols-2">
                <Field label={isIn ? 'Incoming Quantity' : 'Outgoing Quantity'} error={errors.qty}>
                  <input className="input" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="0" />
                </Field>
                <Field label="Transaction Date" error={errors.date}>
                  <input className="input" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />
                </Field>
              </div>

              {!isIn && (
                <Field label="Reason" error={errors.reason}>
                  <input className="input" list="out-reasons" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Sale, Damaged…" />
                  {Reasons}
                </Field>
              )}

              <Field label="Reference Number">
                <input className="input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder={isIn ? 'PO / delivery receipt no.' : 'Invoice / DR no.'} maxLength={80} />
              </Field>
              <Field label="Notes">
                <textarea className="input min-h-[84px] resize-y" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
              </Field>

              {serverError && <p role="alert" className="rounded-lg border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad">{serverError}</p>}

              <div className="flex justify-end gap-2 border-t border-line pt-5">
                <button type="button" className="btn" onClick={reset} disabled={busy}>Clear</button>
                <button type="submit" className="btn-gold" disabled={busy}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}
                  {isIn ? 'Submit Stock In' : 'Submit Stock Out'}
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="card h-fit lg:col-span-2">
          <div className="border-b border-line px-5 py-4"><h3 className="panel-title">Recent {isIn ? 'Stock In' : 'Stock Out'}</h3></div>
          {recent.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">No transactions yet.</p>
          ) : (
            <ul className="divide-y divide-line/60">
              {recent.map((t) => (
                <li key={t.id} className="px-5 py-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="truncate font-medium">{t.product_name}</span>
                    <span className={`shrink-0 font-semibold tabular-nums ${isIn ? 'text-ok' : 'text-bad'}`}>{t.quantity_changed > 0 ? '+' : ''}{fmtNum(t.quantity_changed)}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted">{fmtDateTime(t.created_at)} · {t.performed_by_name ?? 'Unknown'}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
