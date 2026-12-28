import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Clinic, Dashboard as Data } from '../../../shared';
import { api } from '../../api';
import { Card, Empty, ErrorState, Loading } from '../../components/ui';
import { localName } from '../../i18n';
import { day, time } from '../../lib/format';

function Week({ data }: { data: Data }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  const max = Math.max(...data.week.map((d) => d.collectedMinor));
  const weekdayName = (date: string) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
  return (
    <Card>
      <h2 className="mb-4 font-bold">{t('dash.week', { currency: data.currency })}</h2>
      {!max ? <Empty message={t('dash.noMoney')} /> : (
        <ul className="flex items-end gap-1 sm:gap-3">
          {data.week.map((d, i) => (
            <li key={d.date} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-xs">
              <span className="font-bold">{(d.collectedMinor / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>
              <span aria-hidden="true" className={`w-full max-w-12 rounded-t-lg ${i === 6 ? 'bg-gold' : 'bg-slate'}`}
                style={{ height: `${Math.max(2, (d.collectedMinor / max) * 128)}px` }} />
              <span className="w-full truncate text-center text-muted">{weekdayName(d.date)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function Dashboard({ clinicId, clinics }: { clinicId?: string; clinics: Clinic[] }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ['dashboard', clinicId ?? 'all'], queryFn: () => api.dashboard(clinicId), refetchInterval: 30_000,
  });
  const data = query.data;
  if (!data) return query.isError ? <ErrorState onRetry={() => void query.refetch()} /> : <Loading />;
  const money = new Intl.NumberFormat(i18n.language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-EG',
    { style: 'currency', currency: data.currency, maximumFractionDigits: 0 }).format(data.week[6]!.collectedMinor / 100);
  const tile = 'rounded-3xl bg-white p-4 text-start';
  const stat = (label: string, value: string | number) => (
    <>
      <span className="block text-sm text-muted">{label}</span>
      <span className="block text-2xl font-bold sm:text-3xl">{value}</span>
    </>
  );
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className={tile}>{stat(t('dash.appointments'), data.appointments)}</div>
        <div className={tile}>{stat(t('dash.attended'), data.attended)}</div>
        <button type="button" className={`${tile} underline-offset-4 aria-expanded:ring-2 aria-expanded:ring-gold`}
          aria-expanded={open} onClick={() => setOpen(!open)}>
          {stat(t('appt.online'), data.online.total)}
          <span className="text-sm underline">{t(open ? 'dash.hide' : 'dash.show')}</span>
        </button>
        <div className={tile}>{stat(t('dash.collected'), money)}</div>
      </div>
      {open && (
        <Card>
          {!data.online.total && <Empty message={t('dash.noOnline')} />}
          <ul>
            {data.online.items.map((b) => {
              const clinic = clinics.find((c) => c.id === b.clinicId);
              return (
                <li key={b.id} className="flex flex-wrap justify-between gap-2 border-b-2 border-dashed border-ground py-3 last:border-0">
                  <bdi className="font-bold">{b.patientName}</bdi>
                  <span className="text-sm text-muted">
                    {day(b.date)} <bdi dir="ltr">{time(b.startMin)}</bdi>{clinic && !clinicId && `، ${localName(clinic)}`}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Week data={data} />
    </div>
  );
}
