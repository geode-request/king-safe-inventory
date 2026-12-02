import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronLeft, ChevronRight, ClipboardPaste, Copy, FileDown, FileSpreadsheet, FileUp,
  Filter, Loader2, Lock, Package, Pencil, Plus, Redo2, RefreshCw, Search, Trash2, Undo2, X,
} from 'lucide-react';
import { useProducts } from '../../context/ProductsContext';
import { useAuth } from '../../context/AuthContext';
import { usePrefs } from '../../context/PrefsContext';
import { useToast } from '../../context/ToastContext';
import { stockStatus, type Product, type ProductInput, type StockStatus, STATUS_LABEL } from '../../lib/types';
import { fmtDateTime, fmtNum, fmtTime, todayISO } from '../../lib/format';
import { downloadTable, parseClipboard, type FileFormat } from '../../lib/io';
import { ConfirmDialog, STATUS_DOT } from '../ui';
import { COLS, parseCell, type ColKey, type EditableKey } from './columns';
import { MenuButton, MenuItem, Sep, ToolBtn } from './SheetToolbar';
import ProductModal from './ProductModal';
import ImportDialog from './ImportDialog';

const ROW_H = { compact: 28, comfortable: 36, spacious: 44 } as const;
const ROWNUM_W = 56;
const WIDTH_KEY = 'kingsafe.colwidths.v1';
const PAGE_SIZES = [25, 50, 100, 200, 500];

interface Cell { id: string; c: number }
interface Change { id: string; key: EditableKey; oldValue: string | number; newValue: string | number }
interface Editing { id: string; c: number; value: string; from: 'cell' | 'bar'; select: boolean }
type Move = 'down' | 'right' | 'left' | 'none';

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function loadWidths(): Record<ColKey, number> {
  const d = Object.fromEntries(COLS.map((c) => [c.key, c.width])) as Record<ColKey, number>;
  try {
    const raw = localStorage.getItem(WIDTH_KEY);
    if (raw) return { ...d, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return d;
}

function rawText(p: Product, key: ColKey): string {
  switch (key) {
    case 'product_name': return p.product_name;
    case 'unit': return p.unit;
    case 'quantity': return String(p.quantity);
    case 'minimum_stock': return String(p.minimum_stock);
    case 'cost_price': return p.cost_price.toFixed(2);
    case 'selling_price': return p.selling_price.toFixed(2);
    case 'updated_at': return fmtDateTime(p.updated_at);
  }
}

export default function InventoryRegister() {
  const { products, loading, error, lastSync, refresh, updateProduct, deleteProducts } = useProducts();
  const { perms } = useAuth();
  const { prefs, money } = usePrefs();
  const { toast } = useToast();
  const [params] = useSearchParams();
  const canEdit = perms.canEditProducts;
  const rowH = ROW_H[prefs.density];

  // ---- view state -------------------------------------------------------
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [status, setStatus] = useState<'all' | StockStatus>('all');
  const [sort, setSort] = useState<{ key: ColKey; dir: 'asc' | 'desc' }>({ key: 'product_name', dir: 'asc' });
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(prefs.pageSize);
  const [widths, setWidths] = useState(loadWidths);

  useEffect(() => {
    setSearch(params.get('q') ?? '');
    const s = params.get('status');
    setStatus(s === 'normal' || s === 'low' || s === 'out' ? s : 'all');
  }, [params]);
  useEffect(() => { setPage(0); }, [search, status, sort, pageSize]);
  useEffect(() => { try { localStorage.setItem(WIDTH_KEY, JSON.stringify(widths)); } catch { /* ignore */ } }, [widths]);

  // ---- data (optimistic overlay while saving) ---------------------------
  const [overrides, setOverrides] = useState<Record<string, Record<string, string | number>>>({});
  const display = useMemo(
    () => products.map((p) => (overrides[p.id] ? ({ ...p, ...overrides[p.id] } as Product) : p)),
    [products, overrides],
  );
  const byId = useMemo(() => new Map(display.map((p) => [p.id, p])), [display]);

  const totals = useMemo(() => {
    let units = 0, value = 0;
    for (const p of display) { units += p.quantity; value += p.quantity * p.cost_price; }
    return { units, value };
  }, [display]);

  const statusCounts = useMemo(() => {
    const c = { all: display.length, normal: 0, low: 0, out: 0 };
    for (const p of display) c[stockStatus(p)]++;
    return c;
  }, [display]);

  const view = useMemo(() => {
    const t = search.trim().toLowerCase();
    const m = sort.dir === 'asc' ? 1 : -1;
    return display
      .filter((p) => (!t || p.product_name.toLowerCase().includes(t)) && (status === 'all' || stockStatus(p) === status))
      .sort((a, b) => {
        const av = a[sort.key], bv = b[sort.key];
        if (typeof av === 'string' && typeof bv === 'string') return av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' }) * m;
        return ((av as number) - (bv as number)) * m;
      });
  }, [display, search, status, sort]);

  const pageCount = Math.max(1, Math.ceil(view.length / pageSize));
  const curPage = Math.min(page, pageCount - 1);
  const rows = useMemo(() => view.slice(curPage * pageSize, (curPage + 1) * pageSize), [view, curPage, pageSize]);
  const rowIndex = useMemo(() => new Map(rows.map((p, i) => [p.id, i])), [rows]);

  // ---- selection --------------------------------------------------------
  const [active, setActive] = useState<Cell | null>(null);
  const [anchor, setAnchor] = useState<Cell | null>(null);
  const [rowSel, setRowSel] = useState<Set<string>>(new Set());
  const dragging = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const activeIdx = active ? rowIndex.get(active.id) : undefined;
  const anchorIdx = anchor ? rowIndex.get(anchor.id) : undefined;
  const range = active && anchor && activeIdx !== undefined && anchorIdx !== undefined
    ? {
        r0: Math.min(activeIdx, anchorIdx), r1: Math.max(activeIdx, anchorIdx),
        c0: Math.min(active.c, anchor.c), c1: Math.max(active.c, anchor.c),
      }
    : null;

  const selectAt = (r: number, c: number, extend = false) => {
    if (!rows.length) return;
    const cell = { id: rows[clamp(r, 0, rows.length - 1)].id, c: clamp(c, 0, COLS.length - 1) };
    setActive(cell);
    if (!extend) setAnchor(cell);
    setRowSel(new Set());
  };

  useEffect(() => {
    const up = () => { dragging.current = false; };
    window.addEventListener('mouseup', up);
    return () => window.removeEventListener('mouseup', up);
  }, []);

  useEffect(() => {
    if (!active) return;
    containerRef.current?.querySelector(`[data-cell="${active.id}-${active.c}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active]);

  // ---- saving + undo/redo ----------------------------------------------
  const [saving, setSaving] = useState(0);
  const [saveErr, setSaveErr] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [history, setHistory] = useState<{ undo: Change[][]; redo: Change[][] }>({ undo: [], redo: [] });

  const applyChanges = useCallback(async (changes: Change[], record: boolean): Promise<boolean> => {
    if (!changes.length) return true;
    const patches = new Map<string, Record<string, string | number>>();
    for (const c of changes) patches.set(c.id, { ...(patches.get(c.id) ?? {}), [c.key]: c.newValue });

    setOverrides((o) => {
      const n = { ...o };
      for (const [id, patch] of patches) n[id] = { ...(n[id] ?? {}), ...patch };
      return n;
    });
    setSaving((n) => n + 1);

    const entries = [...patches.entries()];
    const results = await Promise.allSettled(entries.map(([id, patch]) => updateProduct(id, patch as Partial<ProductInput>)));
    const failedIds = new Set<string>();
    let firstErr = '';
    results.forEach((r, i) => {
      if (r.status === 'rejected') { failedIds.add(entries[i][0]); firstErr ||= (r.reason as Error).message; }
    });

    setOverrides((o) => {
      const n = { ...o };
      for (const [id] of entries) delete n[id];
      return n;
    });
    setSaving((n) => n - 1);

    if (failedIds.size) {
      setSaveErr(true);
      toast('error', `${failedIds.size} change${failedIds.size > 1 ? 's' : ''} not saved: ${firstErr}`);
    } else {
      setSaveErr(false);
      setSavedAt(new Date());
    }
    const okChanges = changes.filter((c) => !failedIds.has(c.id));
    if (record && okChanges.length) setHistory((h) => ({ undo: [...h.undo.slice(-99), okChanges], redo: [] }));
    return failedIds.size === 0;
  }, [updateProduct, toast]);

  const undo = async () => {
    if (!canEdit) return;
    const batch = history.undo[history.undo.length - 1];
    if (!batch) return toast('info', 'Nothing to undo.');
    setHistory((h) => ({ ...h, undo: h.undo.slice(0, -1) }));
    const ok = await applyChanges(batch.map((c) => ({ ...c, oldValue: c.newValue, newValue: c.oldValue })), false);
    setHistory((h) => (ok ? { ...h, redo: [...h.redo, batch] } : { ...h, undo: [...h.undo, batch] }));
    if (ok) toast('info', `Undid ${batch.length} change${batch.length > 1 ? 's' : ''}.`);
  };
  const redo = async () => {
    if (!canEdit) return;
    const batch = history.redo[history.redo.length - 1];
    if (!batch) return toast('info', 'Nothing to redo.');
    setHistory((h) => ({ ...h, redo: h.redo.slice(0, -1) }));
    const ok = await applyChanges(batch, false);
    setHistory((h) => (ok ? { ...h, undo: [...h.undo, batch] } : { ...h, redo: [...h.redo, batch] }));
    if (ok) toast('info', `Redid ${batch.length} change${batch.length > 1 ? 's' : ''}.`);
  };

  // ---- editing ----------------------------------------------------------
  const [editing, setEditingState] = useState<Editing | null>(null);
  const editingRef = useRef<Editing | null>(null);
  const setEdit = (e: Editing | null) => { editingRef.current = e; setEditingState(e); };
  const cellInputRef = useRef<HTMLInputElement>(null);
  const barRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing?.from === 'cell' && cellInputRef.current && document.activeElement !== cellInputRef.current) {
      cellInputRef.current.focus();
      if (editing.select) cellInputRef.current.select();
    }
  }, [editing?.id, editing?.c, editing?.from]); // eslint-disable-line react-hooks/exhaustive-deps

  const startEdit = (id: string, c: number, seed?: string, from: 'cell' | 'bar' = 'cell') => {
    const p = byId.get(id);
    if (!p) return;
    if (!canEdit) return toast('info', 'Your role has read-only access to inventory.');
    if (!COLS[c].editable) return toast('info', `${COLS[c].label} is maintained automatically.`);
    setEdit({ id, c, value: seed ?? rawText(p, COLS[c].key), from, select: seed === undefined });
  };

  const commitEdit = (move: Move, via: 'key' | 'blur') => {
    const e = editingRef.current;
    if (!e) return;
    const p = byId.get(e.id);
    const def = COLS[e.c];
    if (!p) return setEdit(null);
    const parsed = parseCell(def.key as EditableKey, e.value, p.id, display);
    if (!parsed.ok) {
      toast('error', `${def.label}: ${parsed.error}${via === 'blur' ? ' — change not saved.' : ''}`);
      if (via === 'blur') setEdit(null);
      return;
    }
    setEdit(null);
    const cur = p[def.key as EditableKey];
    if (cur !== parsed.value) void applyChanges([{ id: p.id, key: def.key as EditableKey, oldValue: cur, newValue: parsed.value }], true);
    if (via === 'key') {
      containerRef.current?.focus({ preventScroll: true });
      const r = rowIndex.get(p.id) ?? 0;
      if (move === 'down') selectAt(r + 1, e.c);
      else if (move === 'right') selectAt(r, e.c + 1);
      else if (move === 'left') selectAt(r, e.c - 1);
    }
  };

  const cancelEdit = () => {
    setEdit(null);
    containerRef.current?.focus({ preventScroll: true });
  };

  // ---- clipboard --------------------------------------------------------
  const copyText = () => {
    if (!range) return '';
    const lines: string[] = [];
    for (let r = range.r0; r <= range.r1; r++) {
      const cells: string[] = [];
      for (let c = range.c0; c <= range.c1; c++) cells.push(rawText(rows[r], COLS[c].key));
      lines.push(cells.join('\t'));
    }
    return lines.join('\n');
  };
  const cellCount = range ? (range.r1 - range.r0 + 1) * (range.c1 - range.c0 + 1) : 0;

  const doCopy = async () => {
    const t = copyText();
    if (!t) return toast('info', 'Select a cell or range first.');
    try { await navigator.clipboard.writeText(t); toast('success', `Copied ${cellCount} cell${cellCount > 1 ? 's' : ''}.`); }
    catch { toast('error', 'Clipboard access was blocked — click a cell and press Ctrl+C.'); }
  };

  const pasteGrid = (grid: string[][]) => {
    if (!canEdit) return toast('info', 'Your role has read-only access to inventory.');
    if (!grid.length || !range || activeIdx === undefined) return toast('info', 'Select a cell, then paste.');
    const fill = grid.length === 1 && grid[0].length === 1 && (range.r1 > range.r0 || range.c1 > range.c0);
    const nRows = fill ? range.r1 - range.r0 + 1 : grid.length;
    const nCols = fill ? range.c1 - range.c0 + 1 : Math.max(...grid.map((g) => g.length));
    const changes: Change[] = [];
    const errs: string[] = [];
    let skipped = 0;
    for (let i = 0; i < nRows; i++) {
      const p = rows[range.r0 + i];
      if (!p) { skipped += nCols; continue; }
      for (let j = 0; j < nCols; j++) {
        const c = range.c0 + j;
        if (c >= COLS.length) { skipped++; continue; }
        const def = COLS[c];
        if (!def.editable) { skipped++; continue; }
        const raw = fill ? grid[0][0] : grid[i][j] ?? '';
        const parsed = parseCell(def.key as EditableKey, raw, p.id, display);
        if (!parsed.ok) { errs.push(`${def.label} (row ${range.r0 + i + 1}): ${parsed.error}`); continue; }
        const cur = p[def.key as EditableKey];
        if (cur !== parsed.value) changes.push({ id: p.id, key: def.key as EditableKey, oldValue: cur, newValue: parsed.value });
      }
    }
    if (changes.length) void applyChanges(changes, true);
    if (errs.length) toast('error', `Pasted ${changes.length}, rejected ${errs.length}. First problem — ${errs[0]}`);
    else if (!changes.length) toast('info', 'Nothing changed — pasted values match the current data.');
    else toast('success', `Pasted ${changes.length} value${changes.length > 1 ? 's' : ''}${skipped ? ` (${skipped} read-only/out-of-range skipped)` : ''}.`);
  };

  const doPasteButton = async () => {
    try { pasteGrid(parseClipboard(await navigator.clipboard.readText())); }
    catch { toast('info', 'The browser blocked clipboard reading — click a cell and press Ctrl+V instead.'); }
  };

  // ---- keyboard ---------------------------------------------------------
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    if (mod && k.toLowerCase() === 'z') { e.preventDefault(); void (e.shiftKey ? redo() : undo()); return; }
    if (mod && k.toLowerCase() === 'y') { e.preventDefault(); void redo(); return; }
    if (mod && k.toLowerCase() === 'a') {
      e.preventDefault();
      if (rows.length) { setAnchor({ id: rows[0].id, c: 0 }); setActive({ id: rows[rows.length - 1].id, c: COLS.length - 1 }); }
      return;
    }
    if (mod) return; // copy/paste handled by clipboard events
    if (activeIdx === undefined || !active) {
      if (k.startsWith('Arrow') && rows.length) { e.preventDefault(); selectAt(0, 0); }
      return;
    }
    const r = activeIdx, c = active.c;
    const ext = e.shiftKey;
    const page = Math.max(1, Math.floor((containerRef.current?.clientHeight ?? 400) / rowH) - 2);
    switch (k) {
      case 'ArrowUp': e.preventDefault(); selectAt(r - 1, c, ext); break;
      case 'ArrowDown': e.preventDefault(); selectAt(r + 1, c, ext); break;
      case 'ArrowLeft': e.preventDefault(); selectAt(r, c - 1, ext); break;
      case 'ArrowRight': e.preventDefault(); selectAt(r, c + 1, ext); break;
      case 'Tab': e.preventDefault(); selectAt(r, c + (ext ? -1 : 1)); break;
      case 'Home': e.preventDefault(); selectAt(r, 0, ext); break;
      case 'End': e.preventDefault(); selectAt(r, COLS.length - 1, ext); break;
      case 'PageUp': e.preventDefault(); selectAt(r - page, c, ext); break;
      case 'PageDown': e.preventDefault(); selectAt(r + page, c, ext); break;
      case 'Enter': case 'F2': e.preventDefault(); startEdit(active.id, c); break;
      case 'Escape': setRowSel(new Set()); setAnchor(active); break;
      default:
        if (k.length === 1 && !e.altKey) { e.preventDefault(); startEdit(active.id, c, k); }
    }
  };

  const onCopy = (e: React.ClipboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    const t = copyText();
    if (!t) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', t);
    toast('success', `Copied ${cellCount} cell${cellCount > 1 ? 's' : ''}.`);
  };
  const onPaste = (e: React.ClipboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    e.preventDefault();
    pasteGrid(parseClipboard(e.clipboardData.getData('text/plain')));
  };

  // ---- mouse ------------------------------------------------------------
  const onCellDown = (e: React.MouseEvent, p: Product, c: number) => {
    if (e.button !== 0) return;
    if (editingRef.current?.id === p.id && editingRef.current.c === c) return;
    const cell = { id: p.id, c };
    setActive(cell);
    if (!e.shiftKey || !anchor) setAnchor(cell);
    setRowSel(new Set());
    dragging.current = true;
  };
  const onRowHeader = (e: React.MouseEvent, p: Product, i: number) => {
    containerRef.current?.focus({ preventScroll: true });
    const ids = new Set(rowSel);
    if (e.shiftKey && active && activeIdx !== undefined) {
      const [a, b] = [Math.min(activeIdx, i), Math.max(activeIdx, i)];
      ids.clear();
      rows.slice(a, b + 1).forEach((r) => ids.add(r.id));
    } else if (e.ctrlKey || e.metaKey) {
      if (ids.has(p.id)) ids.delete(p.id); else ids.add(p.id);
    } else { ids.clear(); ids.add(p.id); }
    setRowSel(ids);
    setActive({ id: p.id, c: COLS.length - 1 });
    setAnchor({ id: p.id, c: 0 });
  };
  const selectAllRows = () => {
    containerRef.current?.focus({ preventScroll: true });
    setRowSel(new Set(rows.map((r) => r.id)));
  };

  const startResize = (e: React.MouseEvent, key: ColKey) => {
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, w0 = widths[key];
    const move = (ev: MouseEvent) => setWidths((w) => ({ ...w, [key]: clamp(w0 + ev.clientX - x0, 80, 700) }));
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  const toggleSort = (key: ColKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));

  // ---- delete / add / import / export ----------------------------------
  const [showAdd, setShowAdd] = useState(params.get('add') === '1' && canEdit);
  const [toDelete, setToDelete] = useState<Product[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const xlsxInput = useRef<HTMLInputElement>(null);
  const csvInput = useRef<HTMLInputElement>(null);

  const askDelete = () => {
    if (!canEdit) return;
    let ids: string[] = [];
    if (rowSel.size) ids = [...rowSel];
    else if (range) ids = rows.slice(range.r0, range.r1 + 1).map((r) => r.id);
    const list = ids.map((id) => byId.get(id)).filter(Boolean) as Product[];
    if (!list.length) return toast('info', 'Select a row (click its number) or a cell to delete.');
    setToDelete(list);
  };
  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteProducts(toDelete.map((p) => p.id));
      toast('success', `Deleted ${toDelete.length} product${toDelete.length > 1 ? 's' : ''}. Transaction history was kept.`);
      setRowSel(new Set()); setActive(null); setAnchor(null);
      setToDelete(null);
    } catch (e) {
      toast('error', (e as Error).message);
    } finally { setDeleting(false); }
  };

  const exportView = (fmt: FileFormat) => {
    if (!view.length) return toast('info', 'There are no rows to export.');
    downloadTable(
      COLS.map((c) => c.label),
      view.map((p) => [p.product_name, p.quantity, p.unit, p.cost_price, p.selling_price, p.minimum_stock, fmtDateTime(p.updated_at)]),
      `king-safe-inventory-${todayISO()}`, fmt, 'Inventory',
    );
    toast('success', `Exported ${view.length} row${view.length > 1 ? 's' : ''} to ${fmt === 'xlsx' ? 'Excel' : 'CSV'}.`);
  };

  // ---- formula bar ------------------------------------------------------
  const activeProduct = active ? byId.get(active.id) : undefined;
  const activeDef = active ? COLS[active.c] : undefined;
  const barValue = editing ? editing.value : activeProduct && activeDef ? rawText(activeProduct, activeDef.key) : '';
  const nameBox = active && activeIdx !== undefined ? `${COLS[active.c].letter}${curPage * pageSize + activeIdx + 1}` : '—';

  const onBarChange = (v: string) => {
    if (!active) return;
    if (editingRef.current) setEdit({ ...editingRef.current, value: v });
    else startEdit(active.id, active.c, v, 'bar');
  };
  const onBarBlur = (e: React.FocusEvent) => {
    if (editingRef.current?.from === 'bar' && e.relatedTarget !== cellInputRef.current) commitEdit('none', 'blur');
  };
  const onCellInputBlur = (e: React.FocusEvent) => {
    const cur = editingRef.current;
    if (!cur || cur.from !== 'cell') return;
    if (e.relatedTarget === barRef.current) setEdit({ ...cur, from: 'bar' });
    else commitEdit('none', 'blur');
  };

  // ---- status bar stats -------------------------------------------------
  const selStats = useMemo(() => {
    if (!range) return null;
    let sum = 0, n = 0;
    for (let r = range.r0; r <= range.r1; r++) {
      for (let c = range.c0; c <= range.c1; c++) {
        const def = COLS[c];
        if (def.kind === 'int' || def.kind === 'money') { sum += rows[r][def.key as 'quantity'] as number; n++; }
      }
    }
    return n ? { sum, n, money: COLS.slice(range.c0, range.c1 + 1).every((d) => d.kind === 'money') } : null;
  }, [range, rows]);

  const rangeLabel = range
    ? `${COLS[range.c0].letter}${curPage * pageSize + range.r0 + 1}${cellCount > 1 ? `:${COLS[range.c1].letter}${curPage * pageSize + range.r1 + 1}` : ''}`
    : 'No selection';

  const sortLabel = COLS.find((c) => c.key === sort.key)?.label ?? '';
  const filtered = search.trim() !== '' || status !== 'all';

  // ======================================================================
  return (
    <div className="flex h-[calc(100vh-8.5rem)] min-h-[540px] flex-col overflow-hidden rounded-xl border border-gold/25 bg-panel shadow-2xl">
      {/* Title + summary */}
      <div className="relative border-b border-line px-5 py-4">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold to-transparent" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="font-display text-xl font-semibold tracking-[0.18em] text-gold sm:text-2xl">INVENTORY REGISTER</h1>
            {!canEdit && (
              <span className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-0.5 text-[11px] uppercase tracking-wider text-muted">
                <Lock className="h-3 w-3" /> Read-only
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Chip label="Products" value={fmtNum(display.length)} />
            <Chip label="Units" value={fmtNum(totals.units)} />
            <Chip label="Inventory value" value={money(totals.value)} gold />
            <Chip label="Synchronized" value={fmtTime(lastSync)} />
            <SaveIndicator saving={saving} err={saveErr} at={savedAt} />
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-line bg-[#181818] px-3 py-2">
        <ToolBtn icon={Plus} label="Add product" gold text="Add Product" disabled={!canEdit} onClick={() => setShowAdd(true)} />
        <ToolBtn icon={Pencil} label="Edit selected cell (F2)" disabled={!canEdit} onClick={() => active ? startEdit(active.id, active.c) : toast('info', 'Select a cell first.')} />
        <ToolBtn icon={Trash2} label="Delete selected" disabled={!canEdit} onClick={askDelete} />
        <Sep />
        <ToolBtn icon={Undo2} label="Undo (Ctrl+Z)" disabled={!canEdit || !history.undo.length} onClick={() => void undo()} />
        <ToolBtn icon={Redo2} label="Redo (Ctrl+Y)" disabled={!canEdit || !history.redo.length} onClick={() => void redo()} />
        <ToolBtn icon={Copy} label="Copy (Ctrl+C)" onClick={() => void doCopy()} />
        <ToolBtn icon={ClipboardPaste} label="Paste (Ctrl+V)" disabled={!canEdit} onClick={() => void doPasteButton()} />
        <Sep />
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted" />
          <input
            value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search product name…" aria-label="Search by product name"
            className="h-9 w-44 rounded-md border border-line bg-panel pl-8 pr-7 text-sm outline-none transition-all placeholder:text-[#666] focus:w-60 focus:border-gold sm:w-52"
          />
          {search && (
            <button className="absolute right-2 top-2.5 text-muted hover:text-white" onClick={() => setSearch('')} aria-label="Clear search"><X className="h-4 w-4" /></button>
          )}
        </div>
        <MenuButton icon={Filter} label="Filter" active={status !== 'all'}>
          {(close) => (['all', 'normal', 'low', 'out'] as const).map((s) => (
            <MenuItem key={s} selected={status === s} onClick={() => { setStatus(s); close(); }}>
              <span className="flex items-center gap-2">
                {s !== 'all' && <span className={`h-2 w-2 rounded-full ${STATUS_DOT[s]}`} />}
                {s === 'all' ? 'All products' : STATUS_LABEL[s]}
              </span>
              <span className="text-xs text-muted">{statusCounts[s]}</span>
            </MenuItem>
          ))}
        </MenuButton>
        <MenuButton icon={ArrowUpDown} label="Sort" width="w-64">
          {(close) => (
            <>
              {(['product_name', 'quantity', 'cost_price', 'selling_price'] as const).map((k) => (
                <MenuItem key={k} selected={sort.key === k} onClick={() => { setSort((s) => ({ key: k, dir: s.key === k ? s.dir : 'asc' })); close(); }}>
                  <span>{COLS.find((c) => c.key === k)?.label}</span>
                  {sort.key === k && <Check className="h-4 w-4" />}
                </MenuItem>
              ))}
              <div className="my-1 border-t border-line" />
              <MenuItem selected={sort.dir === 'asc'} onClick={() => { setSort((s) => ({ ...s, dir: 'asc' })); close(); }}><span>Ascending (A→Z, low→high)</span></MenuItem>
              <MenuItem selected={sort.dir === 'desc'} onClick={() => { setSort((s) => ({ ...s, dir: 'desc' })); close(); }}><span>Descending (Z→A, high→low)</span></MenuItem>
            </>
          )}
        </MenuButton>
        <Sep />
        <ToolBtn icon={FileUp} label="Import Excel (.xlsx)" disabled={!canEdit} onClick={() => xlsxInput.current?.click()} />
        <ToolBtn icon={FileDown} label="Export Excel (.xlsx)" onClick={() => exportView('xlsx')} />
        <ToolBtn icon={FileSpreadsheet} label="Import CSV" disabled={!canEdit} onClick={() => csvInput.current?.click()} />
        <ToolBtn icon={FileDown} label="Export CSV" onClick={() => exportView('csv')} />
        <Sep />
        <ToolBtn icon={RefreshCw} label="Refresh from database" onClick={() => void refresh().then(() => toast('success', 'Inventory refreshed.'))} />
        <input ref={xlsxInput} type="file" hidden accept=".xlsx,.xls" onChange={(e) => { const f = e.target.files?.[0]; if (f) setImportFile(f); e.target.value = ''; }} />
        <input ref={csvInput} type="file" hidden accept=".csv,text/csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) setImportFile(f); e.target.value = ''; }} />
      </div>

      {/* Formula bar */}
      <div className="flex items-stretch border-b border-line bg-[#121212] text-sm">
        <div className="flex w-20 shrink-0 items-center justify-center border-r border-line font-mono text-xs text-gold">{nameBox}</div>
        <div className="flex w-10 shrink-0 items-center justify-center border-r border-line font-display text-sm italic text-gold/70">fx</div>
        <div className="hidden min-w-0 shrink-0 items-center gap-2 border-r border-line px-3 text-xs md:flex md:max-w-[340px]">
          <span className="rounded bg-gold/10 px-1.5 py-0.5 font-medium text-gold-light">{activeDef?.label ?? 'Column'}</span>
          <span className="truncate text-muted">{activeProduct?.product_name ?? 'No product selected'}</span>
        </div>
        <input
          ref={barRef} value={barValue} onChange={(e) => onBarChange(e.target.value)} onBlur={onBarBlur}
          readOnly={!canEdit || !activeDef?.editable} disabled={!active}
          aria-label="Formula bar — current cell value"
          placeholder={active ? '' : 'Select a cell to view or edit its value'}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); commitEdit('down', 'key'); }
            else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
          }}
          className={`min-w-0 flex-1 bg-transparent px-3 py-2 font-mono text-[13px] outline-none placeholder:text-[#555] ${editing ? 'text-gold-light' : 'text-white'}`}
        />
      </div>

      {error && <div className="border-b border-bad/40 bg-bad/10 px-4 py-2 text-sm text-bad">Could not load inventory: {error} <button className="ml-2 underline" onClick={() => void refresh()}>Retry</button></div>}

      {/* Grid */}
      <div
        ref={containerRef} tabIndex={0} onKeyDown={onKeyDown} onCopy={onCopy} onPaste={onPaste}
        className="relative min-h-0 flex-1 overflow-auto bg-[#0f0f0f] outline-none"
        role="grid" aria-label="Inventory register" aria-rowcount={view.length}
      >
        <table className="border-separate border-spacing-0 text-sm" style={{ width: ROWNUM_W + COLS.reduce((s, c) => s + widths[c.key], 0), tableLayout: 'fixed' }}>
          <colgroup>
            <col style={{ width: ROWNUM_W }} />
            {COLS.map((c) => <col key={c.key} style={{ width: widths[c.key] }} />)}
          </colgroup>
          <thead>
            <tr>
              <th
                onClick={selectAllRows} title="Select all rows on this page"
                className="sticky left-0 top-0 z-30 h-12 cursor-pointer border-b border-r border-b-gold/40 border-r-[#2c2c2c] bg-[#1a1a1a] hover:bg-[#222]"
              >
                <span className="mx-auto block h-3 w-3 rounded-sm border border-gold/60" />
              </th>
              {COLS.map((c) => (
                <th
                  key={c.key} scope="col"
                  className="sticky top-0 z-20 h-12 select-none border-b border-r border-b-gold/40 border-r-[#2c2c2c] bg-[#1a1a1a] p-0"
                >
                  <button
                    type="button" onClick={() => toggleSort(c.key)} title={`Sort by ${c.label}`}
                    className={`flex h-full w-full flex-col justify-center px-3 transition-colors hover:bg-[#222] ${c.align === 'right' ? 'items-end' : 'items-start'}`}
                  >
                    <span className="font-mono text-[10px] leading-none text-gold/60">{c.letter}</span>
                    <span className="mt-1 flex items-center gap-1 text-[11px] font-semibold uppercase leading-none tracking-[0.1em] text-[#e8e8e8]">
                      {c.label}
                      {sort.key === c.key && (sort.dir === 'asc' ? <ArrowUp className="h-3 w-3 text-gold" /> : <ArrowDown className="h-3 w-3 text-gold" />)}
                    </span>
                  </button>
                  <span
                    onMouseDown={(e) => startResize(e, c.key)} role="separator" aria-orientation="vertical" aria-label={`Resize ${c.label}`}
                    className="absolute right-0 top-0 z-10 h-full w-1.5 cursor-col-resize hover:bg-gold/70"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={COLS.length + 1} className="px-6 py-16 text-center">
                  {loading ? (
                    <span className="inline-flex items-center gap-2 text-muted"><Loader2 className="h-4 w-4 animate-spin text-gold" /> Loading inventory…</span>
                  ) : (
                    <div className="flex flex-col items-center">
                      <span className="rounded-full border border-line bg-panel p-3 text-gold"><Package className="h-5 w-5" /></span>
                      <p className="mt-3 font-medium">{filtered ? 'No products match your search or filter' : 'No products yet'}</p>
                      <p className="mt-1 text-sm text-muted">{filtered ? 'Clear the filter to see everything.' : canEdit ? 'Use “Add Product” or import an Excel/CSV file to get started.' : 'An administrator needs to add products.'}</p>
                    </div>
                  )}
                </td>
              </tr>
            )}
            {rows.map((p, r) => {
              const st = stockStatus(p);
              const rowSelected = rowSel.has(p.id);
              const stripe = prefs.stripes && r % 2 === 1 ? 'bg-[#151515]' : 'bg-[#101010]';
              return (
                <tr key={p.id} style={{ height: rowH }} className="group" aria-rowindex={curPage * pageSize + r + 1}>
                  <td
                    onMouseDown={(e) => onRowHeader(e, p, r)}
                    className={`sticky left-0 z-10 cursor-pointer select-none border-b border-r border-b-[#232323] border-r-[#2c2c2c] text-center font-mono text-[11px] ${
                      rowSelected || (range && r >= range.r0 && r <= range.r1) ? 'bg-[#2a2410] text-gold-light' : 'bg-[#1a1a1a] text-muted group-hover:text-white'
                    }`}
                  >
                    {curPage * pageSize + r + 1}
                  </td>
                  {COLS.map((def, c) => {
                    const isActive = active?.id === p.id && active.c === c;
                    const inRange = range && r >= range.r0 && r <= range.r1 && c >= range.c0 && c <= range.c1;
                    const isEditing = editing?.id === p.id && editing.c === c;
                    const pending = overrides[p.id]?.[def.key] !== undefined;
                    const qtyColor = def.key === 'quantity' ? (st === 'out' ? 'text-bad' : st === 'low' ? 'text-warn' : 'text-white') : 'text-white';
                    return (
                      <td
                        key={def.key} data-cell={`${p.id}-${c}`} role="gridcell" aria-selected={isActive}
                        onMouseDown={(e) => onCellDown(e, p, c)}
                        onMouseEnter={() => { if (dragging.current) setActive({ id: p.id, c }); }}
                        onDoubleClick={() => startEdit(p.id, c)}
                        style={isActive ? { boxShadow: 'inset 0 0 0 2px #D4AF37' } : inRange ? { boxShadow: 'inset 0 0 0 1px rgba(212,175,55,0.25)' } : undefined}
                        className={`sheet-cell relative scroll-mt-12 border-b border-r border-b-[#232323] border-r-[#232323] p-0 ${
                          rowSelected ? 'bg-[#2a2410]' : inRange ? 'bg-gold/[0.13]' : `${stripe} group-hover:bg-[#1f1f1f]`
                        } ${def.editable && canEdit ? 'cursor-cell' : 'cursor-default'}`}
                      >
                        {isEditing ? (
                          <input
                            ref={cellInputRef} value={editing.value}
                            onChange={(e) => setEdit({ ...editing, value: e.target.value })}
                            onBlur={onCellInputBlur}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') { e.preventDefault(); commitEdit('down', 'key'); }
                              else if (e.key === 'Tab') { e.preventDefault(); commitEdit(e.shiftKey ? 'left' : 'right', 'key'); }
                              else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
                            }}
                            inputMode={def.kind === 'int' || def.kind === 'money' ? 'decimal' : 'text'}
                            aria-label={`Edit ${def.label}`}
                            style={{ textAlign: def.align, boxShadow: 'inset 0 0 0 2px #F5D77A' }}
                            className="h-full w-full bg-[#1d1b10] px-3 text-sm text-white outline-none"
                          />
                        ) : (
                          <div className={`flex h-full items-center px-3 ${def.align === 'right' ? 'justify-end' : 'justify-start'} ${pending ? 'opacity-70' : ''}`}>
                            {def.key === 'product_name' ? (
                              <span className="flex min-w-0 items-center gap-2.5" title={`${p.product_name} — ${STATUS_LABEL[st]}`}>
                                <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[st]}`} />
                                <span className="truncate font-medium">{p.product_name}</span>
                              </span>
                            ) : (
                              <span className={`truncate tabular-nums ${qtyColor} ${def.key === 'quantity' ? 'font-semibold' : ''} ${def.key === 'updated_at' ? 'text-xs text-muted' : ''}`}>
                                {def.key === 'quantity' ? fmtNum(p.quantity)
                                  : def.key === 'minimum_stock' ? fmtNum(p.minimum_stock)
                                  : def.key === 'cost_price' ? money(p.cost_price)
                                  : def.key === 'selling_price' ? money(p.selling_price)
                                  : def.key === 'updated_at' ? fmtDateTime(p.updated_at)
                                  : p[def.key]}
                              </span>
                            )}
                          </div>
                        )}
                        {pending && <span className="pointer-events-none absolute right-0 top-0 h-0 w-0 border-l-[8px] border-t-[8px] border-l-transparent border-t-gold" />}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Status bar */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line bg-[#181818] px-4 py-2 text-xs text-muted">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-mono text-gold">{rangeLabel}</span>
          {cellCount > 1 && <span>{cellCount} cells</span>}
          {rowSel.size > 0 && <span className="text-gold-light">{rowSel.size} row{rowSel.size > 1 ? 's' : ''} selected</span>}
          {selStats && <span>Count {selStats.n} · Sum {selStats.money ? money(selStats.sum) : fmtNum(selStats.sum, 2)}</span>}
          <span className="hidden lg:inline">Sorted by {sortLabel} ({sort.dir === 'asc' ? '↑' : '↓'})</span>
        </div>
        <div className="flex items-center gap-3">
          <span>
            {view.length === 0 ? '0 rows' : `${curPage * pageSize + 1}–${Math.min((curPage + 1) * pageSize, view.length)} of ${fmtNum(view.length)}`}
            {filtered && ` (filtered from ${fmtNum(display.length)})`}
          </span>
          <select
            value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} aria-label="Rows per page"
            className="rounded border border-line bg-panel px-1.5 py-1 text-xs text-white outline-none focus:border-gold"
          >
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n} / page</option>)}
          </select>
          <button className="rounded border border-line p-1 hover:border-gold hover:text-gold disabled:opacity-30" disabled={curPage === 0} onClick={() => setPage(curPage - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
          <span className="tabular-nums">{curPage + 1} / {pageCount}</span>
          <button className="rounded border border-line p-1 hover:border-gold hover:text-gold disabled:opacity-30" disabled={curPage >= pageCount - 1} onClick={() => setPage(curPage + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>

      {showAdd && <ProductModal onClose={() => setShowAdd(false)} />}
      {importFile && <ImportDialog file={importFile} onClose={() => setImportFile(null)} />}
      {toDelete && (
        <ConfirmDialog
          danger busy={deleting} title={`Delete ${toDelete.length} product${toDelete.length > 1 ? 's' : ''}?`} confirmLabel="Delete"
          onCancel={() => setToDelete(null)} onConfirm={() => void confirmDelete()}
          message={
            <>
              <p>This permanently removes:</p>
              <ul className="my-2 list-disc pl-5 text-white">
                {toDelete.slice(0, 5).map((p) => <li key={p.id}>{p.product_name}</li>)}
                {toDelete.length > 5 && <li>…and {toDelete.length - 5} more</li>}
              </ul>
              <p>Stock History for these products is preserved. Deleting cannot be undone.</p>
            </>
          }
        />
      )}
    </div>
  );
}

function Chip({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <span className="inline-flex items-baseline gap-2 rounded-md border border-line bg-card px-3 py-1.5">
      <span className="text-[10px] uppercase tracking-wider text-muted">{label}</span>
      <span className={`font-semibold tabular-nums ${gold ? 'text-gold-light' : 'text-white'}`}>{value}</span>
    </span>
  );
}

function SaveIndicator({ saving, err, at }: { saving: number; err: boolean; at: Date | null }) {
  if (saving > 0) return <span className="inline-flex items-center gap-1.5 text-gold"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</span>;
  if (err) return <span className="inline-flex items-center gap-1.5 text-bad">Last save failed</span>;
  if (at) return <span className="inline-flex items-center gap-1.5 text-ok"><Check className="h-3.5 w-3.5" /> Saved {fmtTime(at)}</span>;
  return <span className="text-muted">No unsaved changes</span>;
}
