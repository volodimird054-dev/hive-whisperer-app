export type Cell = string | number | boolean | null | undefined;
export type JournalSection = { title: string; headers: string[]; rows: Cell[][] };
export type JournalFilters = { from: string; to: string; pointId: string };
export type JournalOrientation = 'landscape' | 'portrait';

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
export function journalPrintHtml(name: string, subtitle: string, sections: JournalSection[], orientation: JournalOrientation = 'landscape') {
  const esc = escapeJournalHtml;
  const pageOrientation = orientation === 'portrait' ? 'portrait' : 'landscape';
  const orientationLabel = pageOrientation === 'portrait' ? 'книжкова' : 'альбомна';
  return `<!doctype html><html lang="uk"><head><meta charset="utf-8"><title>Журнал — ${esc(name)}</title><style>
    @page{size:A4 ${pageOrientation};margin:8mm}body{font-family:Arial,sans-serif;color:#111;background:#fff;margin:24px}h1{font-size:18px;margin:0 0 6px}h2{font-size:13px;margin:0 0 5px;break-after:avoid;page-break-after:avoid}p{font-size:10px;margin:5px 0}section{margin-top:12px;break-inside:avoid;page-break-inside:avoid}table{border-collapse:collapse;width:100%;font-size:9px;table-layout:fixed;break-inside:avoid;page-break-inside:avoid}th,td{border:1px solid #999;padding:3px;overflow-wrap:anywhere;white-space:pre-wrap;vertical-align:top;line-height:1.25}th{background:#eee}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}button{padding:12px 18px;cursor:pointer}@media print{.controls{display:none}body{margin:0}p{orphans:3;widows:3}}
    </style></head><body><div class="controls"><button id="print">Друк / Зберегти в PDF</button><p>У вікні друку виберіть «Зберегти в PDF». Формат — А4, орієнтація — ${orientationLabel}. Якщо телефон змінив орієнтацію, виберіть її також у налаштуваннях друку.</p><p>Таблиці, що вміщуються на одному аркуші, друкуються цілком. Довші продовжуються на наступних аркушах із повторенням заголовків.</p></div><h1>Журнал пасіки «${esc(name)}»</h1><p>${esc(subtitle)}</p><p>Порода та рік матки — поточні дані картки, не історичні. Фото не входять до експорту. Цей журнал не замінює офіційні ветеринарні документи.</p>${sections.filter(s => s.rows.length).map(s => `<section><h2>${esc(s.title)} (${s.rows.length})</h2><table><thead><tr>${s.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${s.rows.map(row => `<tr>${row.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`).join('') || '<p>За вибраний період записів немає.</p>'}</body></html>`;
}
