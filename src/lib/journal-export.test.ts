import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readAllPages, inJournalPeriod, journalCsv, journalPrintHtml } from './journal-export';
describe('journal export', () => {
  test('exports all pages even when the backend returns fewer than requested', async () => {
    const source = Array.from({ length: 1201 }, (_, i) => i);
    const result = await readAllPages<number>(async (offset) => ({ data: source.slice(offset, offset + 73), error: null }));
    assert.deepEqual(result, source);
  });
  test('fails rather than creating an incomplete journal', async () => {
    await assert.rejects(readAllPages(async () => ({ data: null, error: new Error('failed') })), /повний журнал/);
  });
  test('period includes both boundary dates and supports all-time export', () => {
    const f = { from: '2026-01-01', to: '2026-12-31' };
    assert.equal(inJournalPeriod('2026-01-01', f), true);
    assert.equal(inJournalPeriod('2026-12-31', f), true);
    assert.equal(inJournalPeriod('2025-12-31', f), false);
    assert.equal(inJournalPeriod('2027-01-01', f), false);
    assert.equal(inJournalPeriod('2025-12-31', { from: '', to: '' }), true);
  });
  test('CSV supports Cyrillic, quotes, multiline notes, zero and formula protection', () => {
    const csv = journalCsv({ title: 'Огляди', headers: ['Нотатки', 'Рамки'], rows: [['Бджоли; "спокійні"\nОгляд', 0], ['=1+1', null]] });
    assert.equal(csv, '\uFEFF"Нотатки";"Рамки"\r\n"Бджоли; ""спокійні""\nОгляд";"0"\r\n"\'=1+1";""');
  });
  test('print document escapes all user content and sets landscape A4', () => {
    const html = journalPrintHtml('<img src=x onerror=alert(1)>', 'Період', [{ title: 'Огляди', headers: ['Нотатки'], rows: [['<script>alert(1)</script>']] }]);
    assert.equal(html.includes('<script>'), false);
    assert.equal(html.includes('<img'), false);
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(html.includes('size:A4 landscape'));
  });
  test('print uses the selected orientation and matching instructions', () => {
    const portrait = journalPrintHtml('Пасіка', 'Період', [], 'portrait');
    assert.ok(portrait.includes('size:A4 portrait'));
    assert.ok(portrait.includes('орієнтація — книжкова'));
    const landscape = journalPrintHtml('Пасіка', 'Період', [], 'landscape');
    assert.ok(landscape.includes('size:A4 landscape'));
    assert.ok(landscape.includes('орієнтація — альбомна'));
  });
  test('print omits empty sections without losing filled sections', () => {
    const html = journalPrintHtml('Пасіка', 'Період', [
      { title: 'Обробки', headers: ['Дата'], rows: [] },
      { title: 'Огляди', headers: ['Дата'], rows: [['2026-12-20']] },
    ]);
    assert.ok(!html.includes('Обробки'));
    assert.ok(html.includes('Огляди (1)'));
    assert.ok(html.includes('2026-12-20'));
  });
});
