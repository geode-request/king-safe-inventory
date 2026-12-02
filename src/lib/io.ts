import * as XLSX from 'xlsx';

export type FileFormat = 'xlsx' | 'csv';

/** Write a table to an .xlsx or .csv download. */
export function downloadTable(
  headers: string[],
  rows: (string | number | null | undefined)[][],
  filename: string,
  format: FileFormat,
  sheetName = 'Sheet1',
) {
  const aoa = [headers, ...rows.map((r) => r.map((c) => (c === null || c === undefined ? '' : c)))];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = headers.map((h, i) => ({
    wch: Math.min(48, Math.max(h.length + 2, ...rows.slice(0, 200).map((r) => String(r[i] ?? '').length + 2))),
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${filename}.${format}`, { bookType: format });
}

export interface ParsedFile {
  headers: string[];
  rows: Record<string, unknown>[];
}

/** Read the first sheet of an .xlsx / .xls / .csv file. */
export async function parseFile(file: File): Promise<ParsedFile> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) throw new Error('The file has no readable sheet.');
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', blankrows: false });
  if (!grid.length) throw new Error('The file is empty.');
  const headers = (grid[0] as unknown[]).map((h) => String(h ?? '').trim());
  const rows = grid.slice(1).map((r) => {
    const o: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      if (h) o[h] = (r as unknown[])[i] ?? '';
    });
    return o;
  });
  return { headers, rows };
}

/** Parse tab/newline-delimited clipboard text into a grid. */
export function parseClipboard(text: string): string[][] {
  const t = text.replace(/\r\n/g, '\n').replace(/\n$/, '');
  if (!t) return [];
  return t.split('\n').map((line) => line.split('\t'));
}
