import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Clinic, Role } from '../../../shared';
import { Button, Card, Empty, ErrorState, Loading } from '../../components/ui';
import { day, today } from '../../lib/format';
import type { Draft } from '../appointments/BookingDialog';
import { NewBooking } from '../appointments/NewBooking';
import { localName } from '../../i18n';
import { Row } from '../appointments/Row';
import { useDay } from '../appointments/useDay';

/** Today's appointments, laid out as in docs/design. */
export function Today({ clinics, role }: { clinics: Clinic[]; role: Role }) {
  const { t } = useTranslation();
  const date = today();
  const [draft, setDraft] = useState<Draft | null>(null);
  const { appointments, groups, doctors } = useDay(date, clinics);
  const nameOf = (id: string) => {
    const c = clinics.find((x) => x.id === id);
    return clinics.length > 1 && c ? localName(c) : undefined;
  };
  const list = (appointments.data?.appointments ?? []).filter((a) => a.status !== 'cancelled');
  const stats = [
    ['count', list.length],
    ['arrived', list.filter((a) => a.status === 'arrived').length],
    ['fromOnline', list.filter((a) => a.source === 'online').length],
  ] as const;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted">{day(date)}</p>
        {role !== 'doctor' && <Button onClick={() => setDraft({ date })}>{t('appt.new')}</Button>}
      </div>
      {appointments.isPending && <Loading />}
      {appointments.isError && <ErrorState onRetry={() => void appointments.refetch()} />}
      {appointments.data && (
        <>
          {/* The owner has the dashboard above instead. */}
          {role !== 'owner' && <dl className="grid grid-cols-3 gap-3">
            {stats.map(([key, n]) => (
              <div key={key} className="rounded-3xl bg-white p-4">
                <dt className="text-sm text-muted">{t(`appt.${key}`)}</dt>
                <dd className="text-3xl font-bold">{n}</dd>
              </div>
            ))}
          </dl>}
          <Card>
            <h2 className="text-lg font-bold">{t('appt.today')}</h2>
            {!list.length && <Empty message={t('appt.empty')} />}
            <ul>
              {list.map((a) => (
                <Row key={a.id} a={a} role={role} doctors={doctors} clinicName={nameOf(a.clinicId)} onMove={(move) => setDraft({ date, move })} />
              ))}
            </ul>
          </Card>
        </>
      )}
      {draft && doctors.length > 0 && <NewBooking groups={groups} draft={draft} onClose={() => setDraft(null)} />}
    </div>
  );
}
