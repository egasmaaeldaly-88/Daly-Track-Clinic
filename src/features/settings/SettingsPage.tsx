import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RESET_WORD, settingsSchema, type Clinic, type SettingsInput } from '../../../shared';
import { api } from '../../api';
import { Button, Card, ErrorState, Field, fieldClass, Loading, Problem } from '../../components/ui';

function Form({ initial }: { initial: SettingsInput }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [data, setData] = useState(initial);
  const save = useMutation({ mutationFn: api.saveSettings, onSuccess: () => client.invalidateQueries() });
  const change = (next: SettingsInput) => { setData(next); save.reset(); };
  const input = (label: string, value: string, set: (v: string) => void, dir: 'rtl' | 'ltr', max = 80) => (
    <Field label={label}>
      <input className={fieldClass} dir={dir} maxLength={max} value={value} onChange={(e) => set(e.target.value)} />
    </Field>
  );
  const center = (k: keyof SettingsInput['center'], dir: 'rtl' | 'ltr', max?: number) =>
    input(t(`settings.${k}`), data.center[k], (v) => change({ ...data, center: { ...data.center, [k]: v } }), dir, max);
  const names = (list: 'clinics' | 'doctors') => data[list].map((row, i) => {
    const set = (k: 'name_ar' | 'name_en') => (v: string) =>
      change({ ...data, [list]: data[list].map((r, j) => (j === i ? { ...r, [k]: v } : r)) });
    return (
      <div key={row.id} className="grid gap-3 sm:grid-cols-2">
        {input(`${t(`settings.${list}Row`, { n: i + 1 })}، ${t('settings.name_ar')}`, row.name_ar, set('name_ar'), 'rtl')}
        {input(`${t(`settings.${list}Row`, { n: i + 1 })}، ${t('settings.name_en')}`, row.name_en, set('name_en'), 'ltr')}
      </div>
    );
  });
  const valid = settingsSchema.safeParse(data).success;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate(data); }}>
      <Card className="space-y-3">
        <h2 className="font-bold">{t('settings.center')}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {center('name_ar', 'rtl')}{center('name_en', 'ltr')}
          {center('address_ar', 'rtl', 160)}{center('address_en', 'ltr', 160)}
          {center('phone', 'ltr', 30)}
        </div>
      </Card>
      <Card className="space-y-3"><h2 className="font-bold">{t('settings.clinics')}</h2>{names('clinics')}</Card>
      <Card className="space-y-3"><h2 className="font-bold">{t('settings.doctors')}</h2>{names('doctors')}</Card>
      {!valid && <p role="alert" className="text-danger">{t('settings.invalid')}</p>}
      <Problem error={save.error} />
      {save.isSuccess && <p role="status" className="rounded-3xl bg-ok px-5 py-3">{t('settings.saved')}</p>}
      <Button type="submit" disabled={!valid || save.isPending}>{t('settings.save')}</Button>
    </form>
  );
}

function ClinicFacts({ clinic }: { clinic: Clinic }) {
  const { t, i18n } = useTranslation();
  const query = useQuery({ queryKey: ['settings', clinic.id], queryFn: () => api.settings(clinic.id) });
  const s = query.data?.settings;
  const lang = i18n.language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  if (!s) return query.isError ? <ErrorState onRetry={() => void query.refetch()} /> : <Loading />;
  return (
    <Card>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['country', new Intl.DisplayNames([lang], { type: 'region' }).of(s.country)],
          ['currency', new Intl.DisplayNames([lang], { type: 'currency' }).of(s.currency)],
          ['timezone', s.timezone],
          ['tax', new Intl.NumberFormat(lang, { style: 'percent' }).format(s.taxRate)],
        ].map(([key, value]) => (
          <div key={key}>
            <dt className="text-sm text-muted">{t(`clinic.${key}`)}</dt>
            <dd className="font-bold"><bdi>{value}</bdi></dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function Reset({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [word, setWord] = useState('');
  const reset = useMutation({
    mutationFn: () => api.reset(word),
    onSuccess: async () => {
      setWord('');
      client.removeQueries({ queryKey: ['settings-all'] });
      await client.invalidateQueries();
      onDone();
    },
  });
  return (
    <Card className="space-y-3">
      <h2 className="font-bold text-danger">{t('reset.title')}</h2>
      <p>{t('reset.body')}</p>
      <p>{t('reset.type')} <strong dir="ltr" className="rounded-full bg-gold-soft px-3 py-1">{RESET_WORD}</strong></p>
      <Field label={t('reset.field')}>
        <input className={fieldClass} dir="ltr" autoComplete="off" autoCapitalize="characters" value={word}
          onChange={(e) => { setWord(e.target.value); reset.reset(); }} />
      </Field>
      <Problem error={reset.error} />
      {reset.isSuccess && <p role="status" className="rounded-3xl bg-ok px-5 py-3">{t('reset.done')}</p>}
      <Button disabled={word !== RESET_WORD || reset.isPending} onClick={() => reset.mutate()}>
        {t(reset.isPending ? 'state.loading' : 'reset.go')}
      </Button>
    </Card>
  );
}

export function SettingsPage({ clinic }: { clinic: Clinic }) {
  // Not refetched on its own: a background refresh must not replace what the owner is typing.
  const query = useQuery({ queryKey: ['settings-all'], queryFn: api.allSettings, staleTime: Infinity, gcTime: 0 });
  const [version, setVersion] = useState(0);
  return (
    <div className="max-w-3xl space-y-4">
      {query.data ? <Form key={version} initial={query.data} />
        : query.isError ? <ErrorState onRetry={() => void query.refetch()} /> : <Loading />}
      <ClinicFacts clinic={clinic} />
      <Reset onDone={() => void query.refetch().then(() => setVersion((v) => v + 1))} />
    </div>
  );
}
