import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { inJournalPeriod, readAllPages } from './journal-export';
import type { Cell, JournalFilters, JournalSection } from './journal-export';
import { METHOD_LABEL, statusLabel, buildStepDefs } from './queens';
import type { QueenMethod, QueenNextAction } from './queens';

type Tables = Database['public']['Tables'];
type Row<T extends keyof Tables> = Tables[T]['Row'];
const label = (v: string | null, map: Record<string, string>) => v ? map[v] ?? v : '';
const works: Record<string, string> = { corpus_on: 'Поставлено корпус', corpus_off: 'Знято корпус', super_on: 'Поставлено магазин', honey_out: 'Відкачано мед', feeding: 'Підгодівля', treatment: 'Лікування', other: 'Інше' };
const aggression = { very_calm: 'Дуже спокійна', calm: 'Спокійна', medium: 'Середня', aggressive: 'Агресивна', very_aggressive: 'Дуже агресивна' };
const swarm = { none: 'Ознак немає', cups_few: 'Поодинокі мисочки', cups_many: 'Багато мисочок', queen_cells: 'Закладені маточники', swarm_state: 'Ройовий стан' };
const date = (v: string | null) => !v ? '' : v.length === 10 ? v.split('-').reverse().join('.') : new Date(v).toLocaleString('uk-UA');

export async function loadJournalPoints(apiaryId: string) {
  return readAllPages<Row<'apiary_points'>>((a, b) => supabase.from('apiary_points').select('*').eq('apiary_id', apiaryId).order('id').range(a, b));
}
export async function loadJournal(apiaryId: string, filters: JournalFilters): Promise<JournalSection[]> {
  if (!navigator.onLine) throw new Error('Для повного вивантаження журналу підключіться до інтернету.');
  const points = await loadJournalPoints(apiaryId);
  const hives = await readAllPages<Row<'hives'>>((a, b) => {
    let q = supabase.from('hives').select('*').eq('apiary_id', apiaryId).order('id');
    if (filters.pointId) q = q.eq('point_id', filters.pointId);
    return q.range(a, b);
  });
  const hiveMap = new Map(hives.map(h => [h.id, h]));
  const pointMap = new Map(points.map(p => [p.id, p]));
  const hiveCells = (id: string): Cell[] => {
    const h = hiveMap.get(id);
    const p = h?.point_id ? pointMap.get(h.point_id) : undefined;
    return [p?.name ?? 'Без точка', h?.number ?? '', p?.kind === 'nuclei' ? 'Нуклеус' : 'Вулик'];
  };
  async function records<T>(read: (ids: string[], a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
    const result: T[] = [];
    for (let i = 0; i < hives.length; i += 100) {
      const ids = hives.slice(i, i + 100).map(h => h.id);
      const rows = await readAllPages<T>((a, b) => read(ids, a, b));
      result.push(...rows);
    }
    return result;
  }
  const [inspections, treatments, feedings] = await Promise.all([
    records<Row<'inspections'>>((ids,a,b) => supabase.from('inspections').select('*').in('hive_id', ids).order('id').range(a,b)),
    records<Row<'treatments'>>((ids,a,b) => supabase.from('treatments').select('*').in('hive_id', ids).order('id').range(a,b)),
    records<Row<'feedings'>>((ids,a,b) => supabase.from('feedings').select('*').in('hive_id', ids).order('id').range(a,b)),
  ]);
  const period = (v: string) => inJournalPeriod(v, filters);
  const sections: JournalSection[] = [
    { title: 'Огляди', headers: ['Дата і час', 'Точок', 'Номер', 'Тип', 'Порода (зараз)', 'Рік матки (зараз)', 'Рамки бджіл', 'Рамки розплоду', 'Матка помічена', 'Статус матки', 'Рівень розплоду', 'Мед', 'Агресивність', 'Роїння', 'Настрій', 'Роботи', 'Нотатки', 'Фото (кількість)'], rows: inspections.filter(i => period(i.inspected_at)).sort((a,b) => a.inspected_at.localeCompare(b.inspected_at)).map(i => [date(i.inspected_at), ...hiveCells(i.hive_id), hiveMap.get(i.hive_id)?.breed, hiveMap.get(i.hive_id)?.queen_year, i.frames_bees, i.frames_brood, i.queen_seen == null ? '' : i.queen_seen ? 'Так' : 'Ні', label(i.queen_status, { present: 'Є', absent: 'Немає', unknown: 'Не перевірено' }), label(i.brood_level, { none: 'Без розплоду', weak: '1–2 рамки', medium: '3–5 рамок', strong: '6+ рамок' }), label(i.honey_level, { none: '0', low: '1–3 рамки', medium: '4–6 рамок', high: '7+ рамок' }), label(i.aggression, aggression), label(i.swarming, swarm), i.mood, (i.works ?? []).map(w => works[w] ?? w).join(', '), i.notes, i.photo_paths?.length ?? 0]) },
    { title: 'Обробки та лікування', headers: ['Дата', 'Точок', 'Номер', 'Тип', 'Препарат', 'Доза', 'Причина', 'Нотатки'], rows: treatments.filter(t => period(t.treated_at)).sort((a,b) => a.treated_at.localeCompare(b.treated_at)).map(t => [date(t.treated_at), ...hiveCells(t.hive_id), t.product, t.dose, t.reason, t.notes]) },
    { title: 'Підгодівлі', headers: ['Дата', 'Точок', 'Номер', 'Тип', 'Корм', 'Кількість', 'Нотатки'], rows: feedings.filter(f => period(f.fed_at)).sort((a,b) => a.fed_at.localeCompare(b.fed_at)).map(f => [date(f.fed_at), ...hiveCells(f.hive_id), f.feed_type, f.amount, f.notes]) },
  ];
  // Batches have no point/apiary foreign key. Never guess it from the mother's display name.
  if (!filters.pointId) {
    const batches = (await readAllPages<Row<'queen_batches'>>((a,b) => supabase.from('queen_batches').select('*').order('id').range(a,b))).filter(b => period(b.grafted_on)).sort((a,b) => a.grafted_on.localeCompare(b.grafted_on));
    const steps: Row<'queen_batch_steps'>[] = [];
    for (let i = 0; i < batches.length; i += 100) {
      const ids = batches.slice(i,i+100).map(b => b.id);
      steps.push(...await readAllPages<Row<'queen_batch_steps'>>((a,b) => supabase.from('queen_batch_steps').select('*').in('batch_id', ids).order('id').range(a,b)));
    }
    sections.push({ title: 'Мої партії маток (за датою закладання, включно з архівом)', headers: ['Партія', 'Материнська сім’я', 'Сценарій', 'Закладання', 'Закладено', 'Прийнято', 'Маточників відібрано', 'Маток вийшло', 'Дата виходу', 'Статус', 'Архів', 'Нотатки'], rows: batches.map(b => [b.name, b.mother_hive, METHOD_LABEL[b.method as QueenMethod] ?? b.method, date(b.grafted_on), b.larvae_count ?? b.count, b.accepted_count, b.cells_harvested, b.virgin_queens_count, date(b.emerged_on), statusLabel(b.status), b.archived_at ? 'Так' : 'Ні', b.notes]) });
    const map = new Map(batches.map(b => [b.id,b]));
    sections.push({ title: 'Технічні карти маток', headers: ['Партія', 'Етап', 'Планова дата', 'Виконано', 'Фактична дата', 'Нотатки'], rows: steps.sort((a,b) => a.batch_id.localeCompare(b.batch_id) || a.sort_order - b.sort_order).map(s => {
      const b = map.get(s.batch_id)!;
      const def = (['cells', 'protectors', 'undecided'] as QueenNextAction[]).flatMap(action => buildStepDefs(b.method as QueenMethod, action)).find(d => d.key === s.step_key);
      return [b.name, def?.title ?? (s.step_key === 'decision' ? 'Вибір подальшої дії' : s.step_key), date(s.planned_on), s.done ? 'Так' : 'Ні', date(s.done_on), s.actual_note];
    }) });
  }
  return sections;
}
