import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useBlocker, useParams } from 'react-router';
import type { PrescriptionItem } from '../../../shared';
import { api, RequestError, visitApi, type VisitDoc, type VisitScreen } from '../../api';
import { Button, Card, chip, ErrorState, Field, fieldClass, Loading, Problem } from '../../components/ui';
import { PrintSheet } from '../../components/PrintSheet';
import { localName } from '../../i18n';
import { unsaved } from '../../lib/unsaved';

const TEXTS = ['complaint', 'diagnosis', 'treatment', 'notes'] as const;
const DRUG = ['name', 'dose', 'frequency', 'duration'] as const;

const toForm = (v: VisitDoc | null) => ({
  complaint: v?.complaint ?? '', diagnosis: v?.diagnosis ?? '', treatment: v?.treatment ?? '', notes: v?.notes ?? '',
  fields: Object.fromEntries(Object.entries(v?.fields ?? {}).map(([k, x]) => [k, String(x)])) as Record<string, string>,
  prescription: (v?.prescription ?? []) as PrescriptionItem[],
});

export function VisitPage() {
  const { id = '' } = useParams();
  // Never cached: the form starts from what is stored now, and later refetches must not replace typing.
  const screen = useQuery({
    queryKey: ['visit', id], queryFn: () => visitApi.open(id), gcTime: 0, refetchOnWindowFocus: false,
  });
  if (screen.data) return <Exam key={id} id={id} data={screen.data} />;
  return screen.isError ? <ErrorState onRetry={() => void screen.refetch()} /> : <Loading />;
}

function Exam({ id, data }: { id: string; data: VisitScreen }) {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const ar = i18n.language === 'ar';
  const [form, setForm] = useState(() => toForm(data.visit));
  const [version, setVersion] = useState(data.visit?.version ?? 0);
  const [done, setDone] = useState(!data.canWrite);
  const [dirty, setDirty] = useState(false);
  const [other, setOther] = useState<VisitDoc | null>(null);
  const history = useQuery({
    queryKey: ['history', data.appointment.patientId],
    queryFn: () => visitApi.history(data.appointment.patientId),
  });
  const [saved, setSaved] = useState(data.visit);
  const clinics = useQuery({ queryKey: ['clinics'], queryFn: api.clinics });
  const clinic = clinics.data?.clinics.find((c) => c.id === data.appointment.clinicId);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    unsaved.dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm(t('visit.leave'))) blocker.proceed();
    else blocker.reset();
  }, [blocker, t]);
  useEffect(() => {
    unsaved.dirty = dirty;
    return () => { unsaved.dirty = false; };
  }, [dirty]);
  const change = (part: Partial<typeof form>) => {
    unsaved.dirty = true;
    setForm((f) => ({ ...f, ...part }));
    setDirty(true);
  };
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = useMutation({
    mutationFn: (finish: boolean) => visitApi.save(id, {
      version,
      complaint: form.complaint, diagnosis: form.diagnosis, treatment: form.treatment, notes: form.notes,
      fields: Object.fromEntries(data.template.fields.flatMap((f) => {
        const value = (form.fields[f.key] ?? '').trim();
        return value ? [[f.key, f.type === 'number' ? Number(value) : value]] : [];
      })),
      prescription: form.prescription.filter((d) => d.name.trim()),
    }, finish),
    onSuccess: ({ visit }) => {
      unsaved.dirty = false;
      setSaved(visit);
      setVersion(visit.version);
      setDone(visit.state === 'completed');
      setDirty(false);
      setOther(null);
      void client.invalidateQueries({ queryKey: ['appointments'] });
      void client.invalidateQueries({ queryKey: ['history'] });
    },
    onError: async (error) => {
      if (!(error instanceof RequestError)) return;
      if (error.status === 401) void client.invalidateQueries({ queryKey: ['me'] });
      // Keep the typed text and show the stored copy beside it.
      if (error.code === 'VISIT_STALE') setOther((await visitApi.open(id)).visit);
    },
  });

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <Card className="space-y-4">
        <h2 className="text-lg font-bold"><bdi>{data.appointment.patientName}</bdi></h2>
        {done && <p className="text-muted">{t('visit.readonly')}</p>}
        <fieldset disabled={done || save.isPending} className="min-w-0 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {data.template.fields.map((f) => (
              <Field key={f.key} label={`${ar ? f.label_ar : f.label_en} ${(ar ? f.unit_ar : f.unit_en) ?? ''}`}>
                <input className={fieldClass} type={f.type} value={form.fields[f.key] ?? ''}
                  onChange={(e) => change({ fields: { ...form.fields, [f.key]: e.target.value } })} />
              </Field>
            ))}
          </div>
          {TEXTS.map((key) => (
            <div key={key} className="space-y-2">
              <Field label={t(`visit.${key}`)}>
                <textarea className="min-h-20 w-full rounded-3xl border border-slate-line p-4" value={form[key]}
                  maxLength={key === 'complaint' || key === 'diagnosis' ? 1000 : 2000}
                  onChange={(e) => change({ [key]: e.target.value })} />
              </Field>
              {(key === 'complaint' || key === 'treatment') && !done && (
                <div className="flex flex-wrap gap-2">
                  {t(`visit.${key}s`).split('|').map((word) => (
                    <button type="button" key={word} className={chip}
                      onClick={() => change({ [key]: form[key] ? `${form[key]}، ${word}` : word })}>{word}</button>
                  ))}
                </div>
              )}
            </div>
          ))}
          <h3 className="font-bold">{t('visit.rx')}</h3>
          {form.prescription.map((drug, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-2">
              {DRUG.map((part) => (
                <input key={part} className={fieldClass} maxLength={part === 'name' ? 120 : 80}
                  aria-label={t(`visit.${part}`)} placeholder={t(`visit.${part}`)} value={drug[part]}
                  onChange={(e) => change({
                    prescription: form.prescription.map((d, n) => (n === i ? { ...d, [part]: e.target.value } : d)),
                  })} />
              ))}
              <Button variant="quiet"
                onClick={() => change({ prescription: form.prescription.filter((_, n) => n !== i) })}>
                {t('visit.remove')}
              </Button>
            </div>
          ))}
          <Button variant="quiet" disabled={form.prescription.length >= 20}
            onClick={() => change({ prescription: [...form.prescription, { name: '', dose: '', frequency: '', duration: '' }] })}>
            {t('visit.addDrug')}
          </Button>
        </fieldset>
        {done && saved?.state === 'completed' && clinic && saved.prescription.length > 0 && (
          <>
            <Button onClick={() => window.print()}>{t('visit.print')}</Button>
            <PrintSheet title={localName(clinic)} badge={t('print.demo')}>
              <p className="my-4 flex flex-wrap justify-between gap-2">
                <strong><bdi>{data.appointment.patientName}</bdi></strong>
                <span>{ar ? saved.doctorNameAr : saved.doctorNameEn}</span>
                <bdi dir="ltr">{saved.date}</bdi>
              </p>
              <h2 className="font-bold">{t('visit.rx')}</h2>
              <ol className="list-decimal ps-6">
                {saved.prescription.map((d, i) => (
                  <li key={i} className="break-inside-avoid py-2">
                    <strong><bdi>{d.name}</bdi></strong>
                    <p>{DRUG.slice(1).filter((k) => d[k]).map((k) => `${t(`visit.${k}`)}: ${d[k]}`).join(' · ')}</p>
                  </li>
                ))}
              </ol>
            </PrintSheet>
          </>
        )}
        <Problem error={save.error} />
        {other && (
          <div className="space-y-2 rounded-3xl bg-ground p-4">
            {TEXTS.map((key) => <p key={key}><strong>{t(`visit.${key}`)}: </strong>{other[key]}</p>)}
            <p>{other.prescription.map((d) => Object.values(d).join(' · ')).join(' | ')}</p>
            {other.state === 'draft' && (
              <Button variant="quiet" onClick={() => { setVersion(other.version); setOther(null); save.reset(); }}>
                {t('visit.saveMine')}
              </Button>
            )}
            <Button variant="quiet" onClick={() => {
              setForm(toForm(other)); setSaved(other); unsaved.dirty = false; setVersion(other.version); setDone(other.state === 'completed');
              setDirty(false); setOther(null); save.reset();
            }}>{t('visit.useSaved')}</Button>
          </div>
        )}
        {!done && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="quiet" disabled={save.isPending} onClick={() => save.mutate(false)}>{t('visit.draft')}</Button>
            <Button disabled={save.isPending || !(form.complaint.trim() || form.diagnosis.trim())}
              onClick={() => save.mutate(true)}>{t('visit.finish')}</Button>
            {save.isSuccess && !dirty && <span role="status">{t('visit.saved')}</span>}
            {!(form.complaint.trim() || form.diagnosis.trim()) && <span className="text-sm text-muted">{t('visit.needed')}</span>}
          </div>
        )}
      </Card>
      <aside className="space-y-4">
        <Card><h3 className="font-bold">{t('visit.allergies')}</h3><p>{data.appointment.allergies ?? t('patient.none')}</p></Card>
        <Card className="space-y-3">
          <h3 className="font-bold">{t('visit.history')}</h3>
          {history.isError && <ErrorState onRetry={() => void history.refetch()} />}
          {history.data?.visits.filter((v) => v.state === 'completed').map((v) => (
            <div key={v.id} className="text-sm">
              <strong dir="ltr">{v.date}</strong>
              <p>{v.diagnosis || v.complaint}</p>
              <p className="text-muted">{v.treatment}</p>
            </div>
          ))}
        </Card>
      </aside>
    </div>
  );
}
