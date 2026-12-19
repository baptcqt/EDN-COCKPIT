// « Ajouter une activité » (bouton + de l'onglet Sport) : une séance faite sans Hevy ni Garmin,
// y compris un jour passé. Elle compte comme les autres : puzzle, flamme, rattrapage, statistiques.
// Rangée dans le planning sport, donc synchronisée avec le code de synchro.
import { useEffect, useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Trash2, Camera, ImagePlus, X } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { useSportStore } from '@/sport/useSportStore';
import { useHaptics } from '@/hooks/useHaptics';
import { generateId, toLocalDateStr } from '@/lib/dateUtils';
import type { HevyWorkout } from '@/sport/hevy';
import { SPORT_TYPES, sportMeta, type SportType } from '@/sport/icons';
import { BottomSheet } from './BottomSheet';
import { ExactDuration } from '@/components/common/ExactDuration';
import { addPhoto, usePhotoSrc } from '@/lib/photos';

const DURATIONS = [20, 30, 45, 60, 90, 120];
/** Sports où la distance a un sens */
const WITH_DISTANCE: SportType[] = ['run', 'bike', 'swim', 'hike'];
/** Type « Garmin » équivalent : les statistiques (km courus…) le reconnaissent */
const GARMIN_TYPE: Partial<Record<SportType, string>> = { run: 'running', bike: 'cycling', swim: 'swimming', hike: 'hiking' };

const pad = (n: number) => String(n).padStart(2, '0');

export function ActivitySheet() {
  const form = useSportStore(s => s.activityForm);
  const close = useSportStore(s => s.closeActivityForm);
  const saveManual = useSportStore(s => s.saveManual);
  const deleteManual = useSportStore(s => s.deleteManual);
  const days = useSportStore(s => s.plan.days);
  const { accentColor: accent, syncCode } = useAppStore(s => s.settings);
  const { vibrateSuccess, vibrateLight } = useHaptics();

  const [type, setType] = useState<SportType>('street');
  const [date, setDate] = useState(toLocalDateStr());
  const [time, setTime] = useState('18:00');
  const [minutes, setMinutes] = useState(60);
  const [km, setKm] = useState('');
  const [kcal, setKcal] = useState('');
  const [note, setNote] = useState('');
  /** Titre libre ; vide = nom du sport */
  const [title, setTitle] = useState('');
  /** Photos (références « photo:<id> ») : elles apparaissent dans les Souvenirs */
  const [photos, setPhotos] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // À l'ouverture : l'activité à modifier, sinon le sport prévu aujourd'hui et l'heure actuelle
  useEffect(() => {
    if (!form) return;
    setConfirmDelete(false);
    const w = form.w;
    if (w) {
      const s = parseISO(w.start_time);
      setType(w.manual?.type ?? 'other');
      setDate(toLocalDateStr(s));
      setTime(`${pad(s.getHours())}:${pad(s.getMinutes())}`);
      setMinutes(Math.max(5, Math.round((Date.parse(w.end_time) - Date.parse(w.start_time)) / 60_000)));
      setKm(w.garmin?.distance ? String(Math.round(w.garmin.distance / 10) / 100).replace('.', ',') : '');
      setKcal(w.garmin?.calories ? String(w.garmin.calories) : '');
      setNote(w.description ?? '');
      setTitle(w.title !== sportMeta(w.manual?.type).title ? w.title : '');
      setPhotos((w.media ?? []).map(m => m.url));
    } else {
      const now = new Date();
      setType(days[String(now.getDay())] ?? 'street');
      setDate(toLocalDateStr());
      // Par défaut : une séance qui vient de finir (début = maintenant − 1 h, au quart d'heure)
      const start = Math.max(0, Math.floor((now.getHours() * 60 + now.getMinutes() - 60) / 15) * 15);
      setTime(`${pad(Math.floor(start / 60))}:${pad(start % 60)}`);
      setMinutes(60);
      setKm(''); setKcal(''); setNote(''); setTitle(''); setPhotos([]);
    }
  }, [form]); // eslint-disable-line react-hooks/exhaustive-deps

  const today = toLocalDateStr();
  const yesterday = toLocalDateStr(addDays(new Date(), -1));
  const meta = sportMeta(type);
  const distM = WITH_DISTANCE.includes(type) ? Math.round(parseFloat(km.replace(',', '.')) * 1000) || 0 : 0;
  const cal = parseInt(kcal, 10) || 0;
  const startMs = new Date(`${date}T${time || '12:00'}:00`).getTime();
  const future = startMs > Date.now();
  // Heure de fin : déduite de la durée, et inversement (une fin avant le début = le lendemain)
  const startMin = time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : 0;
  const endMin = (startMin + minutes) % 1440;
  const endTime = `${pad(Math.floor(endMin / 60))}:${pad(endMin % 60)}`;
  const setEnd = (v: string) => {
    if (!v) return;
    const e = Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
    setMinutes(Math.max(5, (e - startMin + 1440) % 1440 || 1440));
  };

  const save = () => {
    if (future || !form) return;
    const start = new Date(startMs);
    const end = new Date(startMs + minutes * 60_000);
    const w: HevyWorkout = {
      id: form.w?.id ?? `m-${generateId()}`,
      title: title.trim() || meta.title,
      description: note.trim() || null,
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      updated_at: new Date().toISOString(),
      exercises: [],
      manual: { type },
      ...(photos.length ? { media: photos.map(url => ({ type: 'image', url })) } : {}),
      ...(distM || cal ? {
        garmin: {
          type: GARMIN_TYPE[type] ?? 'other', distance: distM || null, duration: minutes * 60, movingDuration: null,
          avgHr: null, maxHr: null, calories: cal || null, elevationGain: null, avgSpeed: distM ? distM / (minutes * 60) : null,
        },
      } : {}),
    };
    saveManual(w, syncCode || null);
    vibrateSuccess();
    close();
  };

  const remove = () => {
    if (!form?.w) return;
    if (!confirmDelete) { setConfirmDelete(true); vibrateLight(); return; }
    deleteManual(form.w.id, syncCode || null);
    close();
  };

  const chip = (active: boolean) => ({
    backgroundColor: active ? accent : 'var(--bg-secondary)',
    color: active ? '#FFFFFF' : 'var(--text-primary)',
  });
  const label = 'mb-2 text-xs font-semibold uppercase';

  return (
    <BottomSheet open={!!form} onClose={close} z={60} header={
      <div className="px-5 pb-2">
        <h2 className="text-[22px] font-bold" style={{ color: 'var(--text-primary)' }}>
          {form?.w ? "Modifier l'activité" : 'Ajouter une activité'}
        </h2>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>Une séance faite sans Hevy ni Garmin : elle compte comme les autres.</p>
      </div>
    }>
      <div className="space-y-5 px-5 pb-8 pt-2">
        <div>
          <h4 className={label} style={{ color: 'var(--text-secondary)' }}>Sport</h4>
          <div className="grid grid-cols-5 gap-1.5">
            {SPORT_TYPES.map(t => (
              <button key={t.id} type="button" onClick={() => setType(t.id)} aria-pressed={type === t.id}
                className="flex flex-col items-center gap-1 rounded-xl px-1 py-2" style={chip(type === t.id)}>
                <t.Icon size={20} color={type === t.id ? '#FFFFFF' : accent} />
                <span className="text-[10.5px] font-semibold leading-tight">{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        <label className="block">
          <span className={`block ${label}`} style={{ color: 'var(--text-secondary)' }}>Titre</span>
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder={meta.title} aria-label="Titre"
            className="w-full rounded-xl px-3 py-2.5 text-sm outline-none" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
        </label>

        <div>
          <h4 className={label} style={{ color: 'var(--text-secondary)' }}>Quand</h4>
          <div className="flex gap-2">
            {[[today, "Aujourd'hui"], [yesterday, 'Hier']].map(([d, l]) => (
              <button key={d} type="button" onClick={() => setDate(d)} className="rounded-xl px-3.5 py-2.5 text-sm font-semibold" style={chip(date === d)}>{l}</button>
            ))}
            <input type="date" value={date} max={today} onChange={e => e.target.value && setDate(e.target.value)} aria-label="Date"
              className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-sm outline-none" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>Début · <span className="first-letter:uppercase">{format(parseISO(date), 'EEE d MMM', { locale: fr })}</span></span>
              <input type="time" value={time} onChange={e => setTime(e.target.value)} aria-label="Heure de début"
                className="w-full rounded-xl px-3 py-2.5 text-sm outline-none" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs" style={{ color: 'var(--text-secondary)' }}>Fin</span>
              <input type="time" value={endTime} onChange={e => setEnd(e.target.value)} aria-label="Heure de fin"
                className="w-full rounded-xl px-3 py-2.5 text-sm outline-none" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
            </label>
          </div>
          {future && <p className="mt-2 text-xs" style={{ color: '#F27979' }}>Cette heure est dans le futur : pour une séance à venir, planifie-la dans l'agenda.</p>}
        </div>

        <div>
          <h4 className={label} style={{ color: 'var(--text-secondary)' }}>Durée</h4>
          <div className="grid grid-cols-6 gap-1.5">
            {DURATIONS.map(m => (
              <button key={m} type="button" onClick={() => setMinutes(m)} className="rounded-xl py-2.5 text-xs font-semibold" style={chip(minutes === m)}>
                {m < 60 ? `${m}m` : m % 60 ? `${Math.floor(m / 60)}h${m % 60}` : `${m / 60}h`}
              </button>
            ))}
          </div>
          <ExactDuration minutes={minutes} accent={accent} onChange={setMinutes} />
        </div>

        <div className="grid grid-cols-2 gap-2">
          {WITH_DISTANCE.includes(type) && (
            <label className="block">
              <span className={`block ${label}`} style={{ color: 'var(--text-secondary)' }}>Distance (km)</span>
              <input inputMode="decimal" value={km} onChange={e => setKm(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="Facultatif"
                className="w-full rounded-xl px-3 py-2.5 text-sm outline-none" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
            </label>
          )}
          <label className="block">
            <span className={`block ${label}`} style={{ color: 'var(--text-secondary)' }}>Calories</span>
            <input inputMode="numeric" value={kcal} onChange={e => setKcal(e.target.value.replace(/\D/g, ''))} placeholder="Facultatif"
              className="w-full rounded-xl px-3 py-2.5 text-sm outline-none" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
          </label>
        </div>

        <label className="block">
          <span className={`block ${label}`} style={{ color: 'var(--text-secondary)' }}>Note</span>
          <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} placeholder="Ce que tu as fait, comment tu t'es senti…"
            className="w-full resize-none rounded-xl px-3 py-2.5 text-sm outline-none" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
        </label>

        {/* Photos : depuis la photothèque ou l'appareil photo */}
        <div>
          <span className={`block ${label}`} style={{ color: 'var(--text-secondary)' }}>Photos</span>
          <div className="flex flex-wrap gap-2">
            {photos.map(ref => (
              <div key={ref} className="relative h-20 w-20">
                <PhotoTile src={ref} />
                <button type="button" aria-label="Retirer la photo" onClick={() => setPhotos(p => p.filter(x => x !== ref))}
                  className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/80">
                  <X size={13} color="#FFFFFF" />
                </button>
              </div>
            ))}
            {[['Photothèque', ImagePlus, false], ['Prendre', Camera, true]].map(([l, Icon, cam]) => (
              <label key={String(l)} className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold"
                style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)', opacity: adding ? 0.5 : 1 }}>
                {(() => { const I = Icon as typeof Camera; return <I size={20} color={accent} />; })()}
                {String(l)}
                <input type="file" accept="image/*" className="hidden" {...(cam ? { capture: 'environment' as const } : { multiple: true })}
                  onChange={async e => {
                    const files = [...(e.target.files ?? [])];
                    e.target.value = '';
                    if (!files.length) return;
                    setAdding(true);
                    try { for (const f of files) { const ref = await addPhoto(f); setPhotos(p => [...p, ref]); } } finally { setAdding(false); }
                  }} />
              </label>
            ))}
          </div>
        </div>

        <button type="button" onClick={save} disabled={future}
          className="w-full rounded-2xl py-3.5 text-[15px] font-bold disabled:opacity-40" style={{ backgroundColor: accent, color: '#FFFFFF' }}>
          {form?.w ? 'Enregistrer' : "Ajouter l'activité"}
        </button>
        {form?.w && (
          <button type="button" onClick={remove} className="flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-semibold"
            style={{ backgroundColor: 'var(--bg-secondary)', color: '#F27979' }}>
            <Trash2 size={16} /> {confirmDelete ? 'Toucher encore pour supprimer' : "Supprimer l'activité"}
          </button>
        )}
      </div>
    </BottomSheet>
  );
}

function PhotoTile({ src }: { src: string }) {
  const url = usePhotoSrc(src);
  return url ? <img src={url} alt="" className="h-full w-full rounded-xl object-cover" /> : <div className="h-full w-full rounded-xl" style={{ backgroundColor: 'var(--bg-secondary)' }} />;
}
