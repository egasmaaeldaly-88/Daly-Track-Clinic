import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import type { Clinic, Role } from '../../../shared';
import { api, type Patient } from '../../api';
import { Button, Card, chip, Empty, ErrorState, Field, fieldClass, Loading } from '../../components/ui';
import { localName } from '../../i18n';
import { day, time, today } from '../../lib/format';
import type { Draft } from './BookingDialog';
import { NewBooking } from './NewBooking';
import { Row } from './Row';
import { useDay } from './useDay';

export function AppointmentsPage({ clinics, role }: { clinics: Clinic[]; role: Role }) {
  const { t } = useTranslation();
  const booking = (useLocation().state as { patient?: Patient } | null)?.patient;
  const [date, setDate] = useState(today);
  const [view, setView] = useState<'day' | 'list'>('day');
  const canBook = role !== 'doctor';
  const [draft, setDraft] = useState<Draft | null>(booking && canBook ? { date: today(), patient: booking } : null);
  const { appointments, groups, doctors } = useDay(date, clinics);
  const many = clinics.length > 1;
  const slots = groups.flatMap((g) => g.doctors.map((d) => ({ clinic: g.clinic, d })));
  const nameOf = (id: string) => {
    const c = clinics.find((x) => x.id === id);
    return many && c ? localName(c) : undefined;
  };
  const free = useQueries({
    queries: (canBook && view === 'day' && date >= today() ? slots : []).map(({ clinic, d }) => ({
      queryKey: ['availability', clinic.id, d.id, date, undefined],
      queryFn: () => api.availability({ clinicId: clinic.id, doctorId: d.id, date }),
      refetchInterval: 30_000,
    })),
  });
  const list = appointments.data?.appointments ?? [];
  const row = (a: (typeof list)[number]) => (
    <Row key={a.id} a={a} role={role} doctors={doctors} clinicName={nameOf(a.clinicId)} onMove={(move) => setDraft({ date: move.date, move })} />
  );

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end justify-between gap-3">
        <Field label={t('appt.date')}>
          <input type="date" className={fieldClass} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-2">
          {(['day', 'list'] as const).map((v) => (
            <button type="button" key={v} aria-pressed={view === v} className={chip} onClick={() => setView(v)}>
              {t(`appt.${v}`)}
            </button>
          ))}
          {canBook && <Button onClick={() => setDraft({ date })}>{t('appt.new')}</Button>}
        </div>
      </Card>
      <h2 className="text-lg font-bold">{day(date)}</h2>
      {appointments.isPending && <Loading />}
      {appointments.isError && <ErrorState onRetry={() => void appointments.refetch()} />}
      {appointments.data && view === 'list' && (
        <Card>{list.length ? <ul>{list.map(row)}</ul> : <Empty message={t('appt.empty')} />}</Card>
      )}
      {appointments.data && view === 'day' && (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          {slots.map(({ clinic, d }, i) => {
            const mine = list.filter((a) => a.doctorId === d.id && a.clinicId === clinic.id && a.status !== 'cancelled');
            const starts = free[i]?.data?.starts ?? [];
            return (
              <Card key={`${clinic.id}-${d.id}`}>
                <h3 className="font-bold">{localName(d)}</h3>
                {many && <p className="text-sm text-muted">{localName(clinic)}</p>}
                {!mine.length && <p className="py-3 text-muted">{t('appt.empty')}</p>}
                <ul>{mine.map(row)}</ul>
                {starts.length > 0 && (
                  <div className="flex flex-wrap gap-2 border-t border-ground pt-3">
                    {starts.map((m) => (
                      <button type="button" key={m} className="min-h-11 rounded-full border border-dashed border-slate-line px-4 text-sm"
                        aria-label={t('appt.free', { time: time(m) })} dir="ltr"
                        onClick={() => setDraft({ date, clinicId: clinic.id, doctorId: d.id, startMin: m })}>+ {time(m)}</button>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
      {draft && doctors.length > 0 && <NewBooking groups={groups} draft={draft} onClose={() => setDraft(null)} />}
    </div>
  );
}
