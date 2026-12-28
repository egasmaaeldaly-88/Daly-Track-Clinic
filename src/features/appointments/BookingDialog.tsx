import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Doctor } from '../../../shared';
import { api, type Appointment, type Patient } from '../../api';
import { Button, Field, fieldClass, Modal, Problem } from '../../components/ui';
import { localName } from '../../i18n';
import { newKey, today } from '../../lib/format';
import { PatientForm } from '../patients/PatientForm';
import { TimePicker } from './TimePicker';

export interface Draft { clinicId?: string; doctorId?: string; date: string; startMin?: number; patient?: Patient; move?: Appointment }
interface Props { clinicId: string; doctors: Doctor[]; draft: Draft; onClose: () => void }

export function BookingDialog({ clinicId, doctors, draft, onClose }: Props) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { move } = draft;
  const [doctorId, setDoctorId] = useState(move?.doctorId ?? draft.doctorId ?? doctors[0]?.id ?? '');
  const [date, setDate] = useState(draft.date < today() ? today() : draft.date);
  const [startMin, setStartMin] = useState<number | null>(draft.startMin ?? null);
  const [patient, setPatient] = useState<Patient | null>(draft.patient ?? null);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const sent = useRef({ body: '', key: '' });

  const availability = useQuery({
    queryKey: ['availability', clinicId, doctorId, date, move?.id],
    queryFn: () => api.availability({ clinicId, doctorId, date, excludeId: move?.id }),
    enabled: !!doctorId && !!date,
  });
  const found = useQuery({
    queryKey: ['patients', q, 1],
    queryFn: () => api.patients(q, 1),
    enabled: !move && !patient && q.trim().length > 1,
  });

  const save = useMutation({
    mutationFn: async () => {
      const slot = { clinicId, doctorId, date, startMin: startMin! };
      if (move) return api.reschedule(move.id, { ...slot, version: move.version });
      const input = { ...slot, patientId: patient!.id };
      // Same request, same key: a double press or a retry cannot book twice.
      const body = JSON.stringify(input);
      if (sent.current.body !== body) sent.current = { body, key: newKey() };
      return api.book(input, sent.current.key);
    },
    onSuccess: onClose,
    onSettled: () => Promise.all(
      ['appointments', 'availability'].map((k) => client.invalidateQueries({ queryKey: [k] })),
    ),
  });
  const reset = () => {
    setStartMin(null);
    save.reset();
  };
  const ready = startMin !== null && (availability.data?.starts.includes(startMin) ?? false) && (move || patient);

  return (
    <Modal title={t(move ? 'appt.reschedule' : 'appt.new')} onClose={onClose}>
      <div className="space-y-4">
        {move && <p className="font-bold"><bdi>{move.patientName}</bdi></p>}
        {!move && patient && (
          <div className="flex items-center justify-between gap-3">
            <p>{t('appt.chosen', { name: patient.fullName })}</p>
            <Button variant="quiet" onClick={() => setPatient(null)}>{t('appt.change')}</Button>
          </div>
        )}
        {!move && !patient && (adding ? (
          <PatientForm onSaved={(p) => { setPatient(p); setAdding(false); }} />
        ) : (
          <div className="space-y-2">
            <Field label={t('appt.patient')}>
              <input type="search" className={fieldClass} placeholder={t('appt.findPatient')} value={q}
                onChange={(e) => setQ(e.target.value)} />
            </Field>
            {found.data?.patients.slice(0, 5).map((p) => (
              <button type="button" key={p.id} onClick={() => setPatient(p)}
                className="flex min-h-11 w-full items-center justify-between rounded-full bg-ground px-4 text-sm">
                <bdi>{p.fullName}</bdi><bdi dir="ltr">{p.phone}</bdi>
              </button>
            ))}
            {found.data && !found.data.patients.length && <p className="text-muted">{t('patient.empty')}</p>}
            <Problem error={found.error} />
            <Button variant="quiet" onClick={() => setAdding(true)}>{t('appt.newPatient')}</Button>
          </div>
        ))}
        <Field label={t('appt.doctor')}>
          <select className={fieldClass} value={doctorId} onChange={(e) => { setDoctorId(e.target.value); reset(); }}>
            {doctors.map((d) => <option key={d.id} value={d.id}>{localName(d)}</option>)}
          </select>
        </Field>
        <Field label={t('appt.date')}>
          <input type="date" className={fieldClass} min={today()} value={date}
            onChange={(e) => { setDate(e.target.value); reset(); }} />
        </Field>
        <TimePicker query={availability} value={startMin} onPick={(m) => { setStartMin(m); save.reset(); }} />
        <Problem error={save.error} />
        <Button className="w-full" disabled={!ready || save.isPending} onClick={() => save.mutate()}>
          {t(move ? 'appt.reschedule' : 'appt.book')}
        </Button>
      </div>
    </Modal>
  );
}
