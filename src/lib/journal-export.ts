export type Cell = string | number | boolean | null | undefined;
export type JournalSection = { title: string; headers: string[]; rows: Cell[][] };
export type JournalFilters = { from: string; to: string; pointId: string };

export async function readAllPages<T>(read: (offset: number, end: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const result = await read(rows.length, rows.length + 499);
    if (result.error) throw new Error("Не вдалося отримати повний журнал. Спробуйте ще раз.");
    if (!result.data?.length) return rows;
    rows.push(...result.data);
  }
}
export function inJournalPeriod(value: string, filters: Pick<JournalFilters, 'from' | 'to'>) {
  // Timestamp records use the user's local calendar day; date-only records do not shift.
  const date = value.length === 10 ? value : localDate(new Date(value));
  return (!filters.from || date >= filters.from) && (!filters.to || date <= filters.to);
}
function localDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function journalCsv(section: JournalSection) {
  const cell = (value: Cell) => {
    let text = value == null ? '' : String(value);
    if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return '\uFEFF' + [section.headers, ...section.rows].map(row => row.map(cell).join(';')).join('\r\n');
}
export function escapeJournalHtml(value: Cell) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}
export function journalPrintHtml(name: string, subtitle: string, sections: JournalSection[]) {
  const esc = escapeJournalHtml;
  return `<!doctype html><html lang="uk"><head><meta charset="utf-8"><title>Журнал — ${esc(name)}</title><style>
    @page{size:A4 landscape;margin:12mm}body{font-family:Arial,sans-serif;color:#111;background:#fff;margin:24px}h1{font-size:24px}h2{font-size:18px;margin-top:26px}p{font-size:12px}table{border-collapse:collapse;width:100%;font-size:10px;table-layout:fixed}th,td{border:1px solid #999;padding:5px;overflow-wrap:anywhere;white-space:pre-wrap;vertical-align:top}th{background:#eee}thead{display:table-header-group}tr{break-inside:avoid}button{padding:12px 18px;cursor:pointer}@media print{.controls{display:none}body{margin:0}h2{break-after:avoid}}
    </style></head><body><div class="controls"><button id="print">Друк / Зберегти в PDF</button><p>У вікні друку виберіть «Зберегти в PDF». Формат — А4, альбомний.</p></div><h1>Журнал пасіки «${esc(name)}»</h1><p>${esc(subtitle)}</p><p>Порода та рік матки — поточні дані картки, не історичні. Фото не входять до експорту. Цей журнал не замінює офіційні ветеринарні документи.</p>${sections.map(s => `<h2>${esc(s.title)} (${s.rows.length})</h2>${s.rows.length ? `<table><thead><tr>${s.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${s.rows.map(row => `<tr>${row.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p>За вибраний період записів немає.</p>'}`).join('')}</body></html>`;
}
