import type { Product } from '../../lib/types';

export type ColKey =
  | 'product_name' | 'quantity' | 'unit' | 'cost_price' | 'selling_price' | 'minimum_stock' | 'updated_at';
export type EditableKey = Exclude<ColKey, 'updated_at'>;

export interface ColDef {
  key: ColKey;
  label: string;
  letter: string;
  width: number;
  align: 'left' | 'right';
  editable: boolean;
  kind: 'text' | 'int' | 'money' | 'date';
}

// EXACTLY the seven approved visible columns. The internal id is never shown.
export const COLS: ColDef[] = [
  { key: 'product_name', label: 'Product Name', letter: 'A', width: 300, align: 'left', editable: true, kind: 'text' },
  { key: 'quantity', label: 'Quantity', letter: 'B', width: 120, align: 'right', editable: true, kind: 'int' },
  { key: 'unit', label: 'Unit', letter: 'C', width: 110, align: 'left', editable: true, kind: 'text' },
  { key: 'cost_price', label: 'Cost Price', letter: 'D', width: 140, align: 'right', editable: true, kind: 'money' },
  { key: 'selling_price', label: 'Selling Price', letter: 'E', width: 140, align: 'right', editable: true, kind: 'money' },
  { key: 'minimum_stock', label: 'Minimum Stock', letter: 'F', width: 140, align: 'right', editable: true, kind: 'int' },
  { key: 'updated_at', label: 'Last Updated', letter: 'G', width: 180, align: 'left', editable: false, kind: 'date' },
];

export type ParseResult = { ok: true; value: string | number } | { ok: false; error: string };

function toNum(raw: string): number | null {
  const s = raw.replace(/[,\s₱$€£¥]/g, '');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Validate and normalise text typed or pasted into a cell. */
export function parseCell(key: EditableKey, raw: string, id: string, all: Product[]): ParseResult {
  const text = raw.trim();
  switch (key) {
    case 'product_name': {
      if (!text) return { ok: false, error: 'Product name cannot be empty' };
      if (text.length > 200) return { ok: false, error: 'Product name is too long (max 200)' };
      const lower = text.toLowerCase();
      if (all.some((p) => p.id !== id && p.product_name.trim().toLowerCase() === lower)) {
        return { ok: false, error: `"${text}" already exists` };
      }
      return { ok: true, value: text };
    }
    case 'unit':
      if (!text) return { ok: false, error: 'Unit cannot be empty' };
      if (text.length > 40) return { ok: false, error: 'Unit is too long (max 40)' };
      return { ok: true, value: text };
    case 'quantity':
    case 'minimum_stock': {
      const n = toNum(text);
      if (n === null || !Number.isInteger(n) || n < 0) return { ok: false, error: 'Enter a whole number, 0 or more' };
      return { ok: true, value: n };
    }
    case 'cost_price':
    case 'selling_price': {
      const n = toNum(text);
      if (n === null || n < 0) return { ok: false, error: 'Enter an amount, 0 or more' };
      return { ok: true, value: Math.round(n * 100) / 100 };
    }
  }
}
