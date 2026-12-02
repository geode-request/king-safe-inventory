import type { Product, ProductInput } from './types';
import type { ParsedFile } from './io';

/** The seven approved inventory columns — nothing else is accepted. */
export const APPROVED_COLUMNS = [
  'Product Name', 'Quantity', 'Unit', 'Cost Price', 'Selling Price', 'Minimum Stock', 'Last Updated',
] as const;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const KEY_BY_NORM: Record<string, keyof ProductInput | 'last_updated'> = {
  productname: 'product_name',
  quantity: 'quantity',
  unit: 'unit',
  costprice: 'cost_price',
  sellingprice: 'selling_price',
  minimumstock: 'minimum_stock',
  lastupdated: 'last_updated',
};
const REQUIRED: (keyof ProductInput)[] = ['product_name', 'quantity', 'unit', 'cost_price', 'selling_price', 'minimum_stock'];

export type ImportAction = 'insert' | 'update' | 'skip';

export interface ImportRow {
  line: number; // spreadsheet row number (header = 1)
  data: ProductInput | null;
  errors: string[];
  kind: 'new' | 'conflict' | 'invalid' | 'duplicate';
  existingId?: string;
  action: ImportAction;
}

export interface ImportAnalysis {
  columnErrors: string[];
  rows: ImportRow[];
}

function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.replace(/[,\s₱$€£¥]/g, '');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function analyzeImport(file: ParsedFile, existing: Product[]): ImportAnalysis {
  const columnErrors: string[] = [];
  const map: Partial<Record<string, string>> = {}; // key -> original header

  const unknown: string[] = [];
  for (const h of file.headers) {
    if (!h) continue;
    const key = KEY_BY_NORM[norm(h)];
    if (!key) unknown.push(h);
    else if (map[key]) columnErrors.push(`Duplicate column "${h}".`);
    else map[key] = h;
  }
  const missing = REQUIRED.filter((k) => !map[k]);
  if (missing.length) {
    const label: Record<string, string> = {
      product_name: 'Product Name', quantity: 'Quantity', unit: 'Unit',
      cost_price: 'Cost Price', selling_price: 'Selling Price', minimum_stock: 'Minimum Stock',
    };
    columnErrors.push(`Missing required column(s): ${missing.map((m) => label[m]).join(', ')}.`);
  }
  if (unknown.length) {
    columnErrors.push(`Unsupported column(s): ${unknown.join(', ')}. Only these columns are allowed: ${APPROVED_COLUMNS.join(', ')}.`);
  }
  if (columnErrors.length) return { columnErrors, rows: [] };

  const byName = new Map(existing.map((p) => [p.product_name.trim().toLowerCase(), p]));
  const seen = new Set<string>();
  const rows: ImportRow[] = [];

  file.rows.forEach((raw, i) => {
    const line = i + 2;
    const errors: string[] = [];
    const get = (k: string) => raw[map[k] as string];

    const name = String(get('product_name') ?? '').trim();
    const unit = String(get('unit') ?? '').trim();
    const qty = toNumber(get('quantity'));
    const cost = toNumber(get('cost_price'));
    const sell = toNumber(get('selling_price'));
    const min = toNumber(get('minimum_stock'));

    if (!name) errors.push('Product Name is required');
    else if (name.length > 200) errors.push('Product Name is too long (max 200)');
    if (!unit) errors.push('Unit is required');
    else if (unit.length > 40) errors.push('Unit is too long (max 40)');
    if (qty === null || qty < 0 || !Number.isInteger(qty)) errors.push('Quantity must be a whole number ≥ 0');
    if (cost === null || cost < 0) errors.push('Cost Price must be a number ≥ 0');
    if (sell === null || sell < 0) errors.push('Selling Price must be a number ≥ 0');
    if (min === null || min < 0 || !Number.isInteger(min)) errors.push('Minimum Stock must be a whole number ≥ 0');

    if (errors.length) {
      rows.push({ line, data: null, errors, kind: 'invalid', action: 'skip' });
      return;
    }
    const data: ProductInput = {
      product_name: name, unit,
      quantity: qty as number,
      cost_price: Math.round((cost as number) * 100) / 100,
      selling_price: Math.round((sell as number) * 100) / 100,
      minimum_stock: min as number,
    };
    const key = name.toLowerCase();
    if (seen.has(key)) {
      rows.push({ line, data, errors: ['Duplicate of an earlier row in this file'], kind: 'duplicate', action: 'skip' });
      return;
    }
    seen.add(key);
    const ex = byName.get(key);
    if (ex) rows.push({ line, data, errors: [], kind: 'conflict', existingId: ex.id, action: 'skip' });
    else rows.push({ line, data, errors: [], kind: 'new', action: 'insert' });
  });

  return { columnErrors, rows };
}
