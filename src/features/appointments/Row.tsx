import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { TRANSITIONS, type Doctor, type Role, type Status } from '../../../shared';
import { api, type Appointment } from '../../api';
import { Button, Problem } from '../../components/ui';
import { BillModal } from '../billing/Billing';
import { PrescriptionModal } from '../../components/Documents';
import { localName } from '../../i18n';
import { time, today, waLink } from '../../lib/format';

const NEXT: Partial<Record<Status, [Status, string]>> = {
  scheduled: ['confirmed', 'appt.confirm'],
  confirmed: ['arrived', 'appt.arrive'],
};
const TONE: Record<Status, string> = {
  scheduled: 'bg-ground', confirmed: 'bg-ground', arrived: 'bg-ok', completed: 'bg-ground text-muted',
  cancelled: 'bg-ground text-danger',
};

interface Props { a: Appointment; role: Role; doctors: Doctor[]; onMove: (a: Appointment) => void; clinicName?: string }

export function Row({ a, role, doctors, onMove, clinicName }: Props) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [billing, setBilling] = useState(false);
  const [rx, setRx] = useState(false);
  const save = useMutation({
    mutationFn: (status: Status) => api.setStatus(a.id, status, a.version),
    onSettled: () => {
      setAsking(false);
      return client.invalidateQueries({ queryKey: ['appointments'] });
    },
  });
  const doctor = doctors.find((d) => d.id === a.doctorId);
  // Arrived and completed are only for today or earlier; the Worker enforces the same rule.
  const next = a.date > today() && a.status !== 'scheduled' ? undefined : NEXT[a.status];
  const upcoming = a.status === 'scheduled' || a.status === 'confirmed';
  const online = a.source === 'online' && a.status === 'scheduled';

  return (
    <li className="space-y-2 border-b-2 border-dashed border-ground py-4 last:border-0">
      <div className="flex flex-wrap items-center gap-3">
        <strong className="w-16 text-xl" dir="ltr">{time(a.startMin)}</strong>
        <div className="min-w-40 flex-1">
          <p className="font-bold"><bdi>{a.patientName}</bdi></p>
          {doctor && <p className="text-sm text-muted">{localName(doctor)}</p>}
          {clinicName && <p className="text-sm text-muted">{clinicName}</p>}
        </div>
        <span className={`rounded-full px-3 py-1 text-sm ${online ? 'bg-gold-soft' : TONE[a.status]}`}>
          {t(online ? 'status.online' : `status.${a.status}`)}
        </span>
        {role === 'doctor' && (a.status === 'arrived' || a.status === 'completed') && (
          <Link className="inline-flex min-h-11 items-center rounded-full bg-gold px-5 text-sm font-bold"
            to={`/visit/${a.id}`}>{t('visit.open')}</Link>
        )}
        {role !== 'doctor' && a.status === 'completed' && (
          <Button onClick={() => setBilling(true)}>{t('bill.open')}</Button>
        )}
        {a.hasPrescription && <Button variant="quiet" onClick={() => setRx(true)}>{t('doc.rx')}</Button>}
        {rx && <PrescriptionModal appointmentId={a.id} onClose={() => setRx(false)} />}
        {billing && <BillModal clinicId={a.clinicId} appointmentId={a.id} onClose={() => setBilling(false)} />}
        {next && (
          <Button className="min-w-32" disabled={save.isPending} onClick={() => save.mutate(next[0])}>{t(next[1])}</Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {a.whatsappAllowed && (
          <a className="inline-flex min-h-11 items-center rounded-full px-3 text-sm underline" target="_blank"
            rel="noreferrer" href={waLink(a.phone)}>{t('appt.whatsapp')}</a>
        )}
        {role !== 'doctor' && upcoming && !asking && (
          <Button variant="quiet" onClick={() => onMove(a)}>{t('appt.reschedule')}</Button>
        )}
        {TRANSITIONS[a.status].includes('cancelled') && (asking ? (
          <>
            <Button variant="quiet" className="font-bold text-danger" disabled={save.isPending}
              onClick={() => save.mutate('cancelled')}>{t('appt.cancelSure')}</Button>
            <Button variant="quiet" onClick={() => setAsking(false)}>{t('appt.keep')}</Button>
          </>
        ) : (
          <Button variant="quiet" onClick={() => setAsking(true)}>{t('appt.cancel')}</Button>
        ))}
      </div>
      <Problem error={save.error} />
    </li>
  );
}
