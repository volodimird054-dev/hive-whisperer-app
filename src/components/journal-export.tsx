import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Download, Printer, Loader2, BookOpen } from 'lucide-react';
import { toast } from 'sonner';
import { loadJournal, loadJournalPoints } from '@/lib/journal-data';
import { journalCsv, journalPrintHtml } from '@/lib/journal-export';
import type { JournalSection, JournalOrientation } from '@/lib/journal-export';

export function JournalExport({ apiaryId, apiaryName }: { apiaryId: string; apiaryName: string }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [pointId, setPointId] = useState('all');
  const [orientation, setOrientation] = useState<JournalOrientation>('landscape');
  const [points, setPoints] = useState<{ id: string; name: string }[]>([]);
  const [pointsError, setPointsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sections, setSections] = useState<JournalSection[] | null>(null);
  const [subtitle, setSubtitle] = useState('');
  useEffect(() => {
    let active = true;
    setSections(null);
    setPointId('all');
    setPointsError(false);
    loadJournalPoints(apiaryId).then(rows => { if (active) setPoints(rows); }).catch(() => { if (active) setPointsError(true); });
    return () => { active = false; };
  }, [apiaryId]);
  function reset() { setSections(null); }
  async function prepare() {
    if (from && to && from > to) return toast.error('Дата початку має бути не пізніше дати завершення.');
    setBusy(true);
    setSections(null);
    try {
      const result = await loadJournal(apiaryId, { from, to, pointId: pointId === 'all' ? '' : pointId });
      setSections(result);
      setSubtitle(`Період: ${from || 'від початку'} — ${to || 'без обмеження'}. Точок: ${pointId === 'all' ? 'усі' : points.find(p => p.id === pointId)?.name ?? ''}. Сформовано: ${new Date().toLocaleString('uk-UA')}.`);
      toast.success('Журнал підготовлено');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Не вдалося підготувати журнал.'); }
    finally { setBusy(false); }
  }
  function download(section: JournalSection, index: number) {
    const url = URL.createObjectURL(new Blob([journalCsv(section)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `journal-${index + 1}-${from || 'all'}-${to || 'all'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function print() {
    if (!sections) return;
    const tab = window.open('', '_blank');
    if (!tab) return toast.error('Дозвольте відкриття нового вікна для друку журналу.');
    tab.opener = null;
    tab.document.open();
    tab.document.write(journalPrintHtml(apiaryName, subtitle, sections, orientation));
    tab.document.close();
    tab.document.getElementById('print')?.addEventListener('click', () => tab.print());
  }
  return <Card className="p-4 space-y-4">
    <div className="flex items-center gap-2"><BookOpen className="w-5 h-5 text-primary" /><h2 className="font-semibold">Експорт журналу</h2></div>
    <p className="text-sm text-muted-foreground">Огляди, обробки, підгодівлі та технічні карти маток. Включно з архівними вуликами й партіями.</p>
    <fieldset disabled={busy} className="space-y-3 min-w-0">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="min-w-0"><Label htmlFor="journal-from">Від дати</Label><Input id="journal-from" type="date" value={from} onChange={e => { setFrom(e.target.value); reset(); }} /></div>
        <div className="min-w-0"><Label htmlFor="journal-to">До дати включно</Label><Input id="journal-to" type="date" value={to} onChange={e => { setTo(e.target.value); reset(); }} /></div>
      </div>
      <p className="text-xs text-muted-foreground">Залиште дати порожніми для всього журналу. Для сезону вкажіть 1 січня — 31 грудня.</p>
      <div><Label htmlFor="journal-point">Точок журналу</Label><Select value={pointId} onValueChange={v => { setPointId(v); reset(); }} disabled={busy}><SelectTrigger id="journal-point"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Усі точки</SelectItem>{points.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent></Select></div>
      <div><Label htmlFor="journal-orientation">Орієнтація друку А4</Label><Select value={orientation} onValueChange={v => setOrientation(v === 'portrait' ? 'portrait' : 'landscape')}><SelectTrigger id="journal-orientation"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="landscape">Альбомна (горизонтальна)</SelectItem><SelectItem value="portrait">Книжкова (вертикальна)</SelectItem></SelectContent></Select></div>
      <p className="text-xs text-muted-foreground">Альбомна зручніша для широких таблиць. Орієнтацію можна змінити без повторної підготовки журналу; CSV не змінюється.</p>
      {pointsError && <p className="text-sm text-destructive">Не вдалося завантажити перелік точків. Оновіть сторінку.</p>}
      <Button onClick={prepare} disabled={busy} className="w-full">{busy && <Loader2 className="w-4 h-4 animate-spin mr-2" />}Підготувати журнал</Button>
    </fieldset>
    <p className="text-xs text-muted-foreground">CSV відкривається в Excel. PDF зберігається через вікно друку у форматі А4. Фото не включаються.</p>
    <p className="text-xs text-muted-foreground">Партії маток не прив’язані до точка: вони включаються лише для «Усі точки», за датою закладання. Записи лікування чи підгодівлі з оглядів залишаються в розділі «Огляди».</p>
    {sections && <div className="space-y-3 border-t pt-3">
      <p className="text-sm">{subtitle}</p>
      <div className="space-y-2">{sections.map((section, i) => <div key={section.title} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg bg-muted/40 p-2"><div className="min-w-0 text-sm">{section.title}<div className="text-xs text-muted-foreground">Записів: {section.rows.length}</div></div><Button variant="outline" size="sm" disabled={!section.rows.length} onClick={() => download(section, i)} aria-label={`Завантажити CSV: ${section.title}`}><Download className="w-4 h-4 mr-1" />CSV</Button></div>)}</div>
      {!sections.some(s => s.rows.length) && <p className="text-sm text-muted-foreground">За вибраний період записів немає.</p>}
      <Button onClick={print} variant="outline" className="w-full"><Printer className="w-4 h-4 mr-2" />Друк / Зберегти в PDF</Button>
    </div>}
  </Card>;
}
