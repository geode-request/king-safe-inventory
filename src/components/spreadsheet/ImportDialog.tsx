import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, FileSpreadsheet, Loader2 } from 'lucide-react';
import { Modal } from '../ui';
import { parseFile } from '../../lib/io';
import { analyzeImport, APPROVED_COLUMNS, type ImportAnalysis, type ImportAction } from '../../lib/importer';
import { supabase, friendlyError } from '../../lib/supabase';
import { useProducts } from '../../context/ProductsContext';
import { usePrefs } from '../../context/PrefsContext';
import { fmtNum } from '../../lib/format';

interface Result { ok: number; failed: number; skipped: number; errors: string[] }

const KIND_STYLE = {
  new: 'text-ok', conflict: 'text-warn', invalid: 'text-bad', duplicate: 'text-bad',
} as const;
const KIND_LABEL = { new: 'New', conflict: 'Already exists', invalid: 'Invalid', duplicate: 'Duplicate in file' } as const;

export default function ImportDialog({ file, onClose }: { file: File; onClose: () => void }) {
  const { products, refresh } = useProducts();
  const { money } = usePrefs();
  const [analysis, setAnalysis] = useState<ImportAnalysis | null>(null);
  const [actions, setActions] = useState<Record<number, ImportAction>>({});
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    let alive = true;
    parseFile(file)
      .then((parsed) => { if (alive) setAnalysis(analyzeImport(parsed, products)); })
      .catch((e) => alive && setLoadError(e.message ?? 'Could not read the file'));
    return () => { alive = false; };
    // analyse once per file; products snapshot at open time is what the user reviews
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  const rows = analysis?.rows ?? [];
  const effective = (line: number, def: ImportAction) => actions[line] ?? def;

  const counts = useMemo(() => {
    let ins = 0, upd = 0, skip = 0, bad = 0;
    for (const r of rows) {
      if (r.kind === 'invalid' || r.kind === 'duplicate') { bad++; continue; }
      const a = effective(r.line, r.action);
      if (a === 'insert') ins++; else if (a === 'update') upd++; else skip++;
    }
    return { ins, upd, skip, bad, conflicts: rows.filter((r) => r.kind === 'conflict').length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, actions]);

  const run = async () => {
    setBusy(true); setProgress(0);
    const res: Result = { ok: 0, failed: 0, skipped: counts.skip + counts.bad, errors: [] };
    const toInsert = rows.filter((r) => r.data && r.kind === 'new' && effective(r.line, r.action) === 'insert');
    const toUpdate = rows.filter((r) => r.data && r.kind === 'conflict' && effective(r.line, r.action) === 'update');
    const total = toInsert.length + toUpdate.length;
    let done = 0;
    const tick = (n = 1) => { done += n; setProgress(total ? Math.round((done / total) * 100) : 100); };

    // Inserts: try chunked bulk inserts, fall back to per-row so failures are counted exactly.
    for (let i = 0; i < toInsert.length; i += 100) {
      const chunk = toInsert.slice(i, i + 100);
      const { error } = await supabase.from('products').insert(chunk.map((r) => r.data!));
      if (!error) { res.ok += chunk.length; tick(chunk.length); continue; }
      for (const r of chunk) {
        const { error: e2 } = await supabase.from('products').insert(r.data!);
        if (e2) { res.failed++; res.errors.push(`Row ${r.line}: ${friendlyError(e2)}`); } else res.ok++;
        tick();
      }
    }
    // Updates (overwrite existing products) — modest concurrency.
    for (let i = 0; i < toUpdate.length; i += 8) {
      await Promise.all(toUpdate.slice(i, i + 8).map(async (r) => {
        const { error } = await supabase.from('products').update(r.data!).eq('id', r.existingId!);
        if (error) { res.failed++; res.errors.push(`Row ${r.line}: ${friendlyError(error)}`); } else res.ok++;
        tick();
      }));
    }
    await refresh();
    setResult(res);
    setBusy(false);
  };

  const canRun = !busy && analysis && !analysis.columnErrors.length && counts.ins + counts.upd > 0;

  return (
    <Modal
      title={`Import — ${file.name}`} onClose={busy ? () => {} : onClose} width="max-w-4xl"
      footer={
        result ? (
          <button className="btn-gold" onClick={onClose}>Done</button>
        ) : (
          <>
            <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
            <button className="btn-gold" onClick={run} disabled={!canRun}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {busy ? `Importing… ${progress}%` : `Import ${counts.ins + counts.upd} row${counts.ins + counts.upd === 1 ? '' : 's'}`}
            </button>
          </>
        )
      }
    >
      {loadError && <p className="text-sm text-bad">{loadError}</p>}
      {!analysis && !loadError && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin text-gold" /> Reading file…</p>}

      {analysis && analysis.columnErrors.length > 0 && (
        <div className="space-y-2">
          {analysis.columnErrors.map((e) => (
            <p key={e} className="flex gap-2 text-sm text-bad"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{e}</p>
          ))}
          <p className="text-sm text-muted">Expected columns: {APPROVED_COLUMNS.join(' · ')} (Last Updated is optional and ignored).</p>
        </div>
      )}

      {result && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="card p-4"><div className="font-display text-2xl text-ok">{result.ok}</div><div className="text-xs text-muted">Imported</div></div>
            <div className="card p-4"><div className="font-display text-2xl text-bad">{result.failed}</div><div className="text-xs text-muted">Failed</div></div>
            <div className="card p-4"><div className="font-display text-2xl text-warn">{result.skipped}</div><div className="text-xs text-muted">Skipped</div></div>
          </div>
          {result.errors.length > 0 && (
            <ul className="max-h-40 overflow-y-auto rounded-lg border border-line bg-card p-3 text-xs text-bad">
              {result.errors.slice(0, 50).map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
          <p className="flex items-center gap-2 text-sm text-ok"><CheckCircle2 className="h-4 w-4" /> Inventory refreshed.</p>
        </div>
      )}

      {analysis && !analysis.columnErrors.length && !result && (
        <>
          <div className="mb-4 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-ok/40 bg-ok/10 px-3 py-1 text-ok">{counts.ins} new</span>
            <span className="rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-gold-light">{counts.upd} overwrite</span>
            <span className="rounded-full border border-warn/40 bg-warn/10 px-3 py-1 text-warn">{counts.conflicts} duplicate name{counts.conflicts === 1 ? '' : 's'} in inventory</span>
            <span className="rounded-full border border-bad/40 bg-bad/10 px-3 py-1 text-bad">{counts.bad} invalid / duplicate rows</span>
          </div>
          {counts.conflicts > 0 && (
            <div className="mb-3 flex items-center gap-2 text-xs">
              <span className="text-muted">Existing products:</span>
              <button className="btn !py-1 !text-xs" onClick={() => setActions(Object.fromEntries(rows.filter((r) => r.kind === 'conflict').map((r) => [r.line, 'skip' as ImportAction])))}>Skip all</button>
              <button className="btn !py-1 !text-xs" onClick={() => setActions(Object.fromEntries(rows.filter((r) => r.kind === 'conflict').map((r) => [r.line, 'update' as ImportAction])))}>Overwrite all</button>
            </div>
          )}
          <div className="max-h-[46vh] overflow-auto rounded-lg border border-line">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="sticky top-0 bg-card">
                <tr><th className="th">Row</th><th className="th">Product Name</th><th className="th text-right">Qty</th><th className="th">Unit</th><th className="th text-right">Cost</th><th className="th text-right">Selling</th><th className="th text-right">Min</th><th className="th">Status / Action</th></tr>
              </thead>
              <tbody>
                {rows.slice(0, 500).map((r) => (
                  <tr key={r.line} className="border-t border-line/60">
                    <td className="px-4 py-2 font-mono text-xs text-muted">{r.line}</td>
                    <td className="px-4 py-2">{r.data?.product_name ?? '—'}</td>
                    <td className="px-4 py-2 text-right">{r.data ? fmtNum(r.data.quantity) : '—'}</td>
                    <td className="px-4 py-2">{r.data?.unit ?? '—'}</td>
                    <td className="px-4 py-2 text-right">{r.data ? money(r.data.cost_price) : '—'}</td>
                    <td className="px-4 py-2 text-right">{r.data ? money(r.data.selling_price) : '—'}</td>
                    <td className="px-4 py-2 text-right">{r.data ? fmtNum(r.data.minimum_stock) : '—'}</td>
                    <td className="px-4 py-2">
                      {r.kind === 'conflict' ? (
                        <select
                          className="rounded border border-line bg-panel px-2 py-1 text-xs text-warn"
                          value={effective(r.line, r.action)}
                          onChange={(e) => setActions((a) => ({ ...a, [r.line]: e.target.value as ImportAction }))}
                        >
                          <option value="skip">Exists — skip</option>
                          <option value="update">Exists — overwrite</option>
                        </select>
                      ) : (
                        <span className={`text-xs ${KIND_STYLE[r.kind]}`} title={r.errors.join('; ')}>
                          {KIND_LABEL[r.kind]}{r.errors.length ? ` — ${r.errors[0]}` : ''}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <p className="p-6 text-center text-sm text-muted"><FileSpreadsheet className="mx-auto mb-2 h-5 w-5 text-gold" />The file has no data rows.</p>}
          </div>
          {rows.length > 500 && <p className="mt-2 text-xs text-muted">Preview shows the first 500 of {rows.length} rows; all rows will be processed.</p>}
        </>
      )}
    </Modal>
  );
}
