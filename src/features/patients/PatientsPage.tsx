import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import type { Role } from '../../../shared';
import { api, type Patient } from '../../api';
import { Button, Card, Empty, ErrorState, fieldClass, Loading, Modal, Problem } from '../../components/ui';
import { birthDay, waLink } from '../../lib/format';
import { PatientHistory } from './PatientHistory';
import { PatientForm } from './PatientForm';
import { Mic, useVoiceLang, VoiceLang, VoiceNotice } from '../../components/Voice';
import { appendText, stopSpeech } from '../../lib/speech';

function Allergies({ patient }: { patient: Patient }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [value, setValue] = useState(patient.allergies ?? '');
  const [lang, setLang] = useVoiceLang();
  const save = useMutation({
    mutationFn: () => api.saveAllergies(patient.id, value),
    onSuccess: (data) => client.setQueryData(['patient', patient.id], data),
  });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="allergies" className="font-bold">{t('patient.allergies')}</label>
        <Mic lang={lang} label={t('patient.allergies')} onText={(text) => setValue((v) => appendText(v, text, 500))} />
        <VoiceLang value={lang} onChange={setLang} />
        <VoiceNotice />
      </div>
      <textarea id="allergies" className="min-h-24 w-full rounded-3xl border border-slate-line p-4" maxLength={500}
        placeholder={t('patient.none')} value={value} onChange={(e) => setValue(e.target.value)} />
      <Problem error={save.error} />
      <Button disabled={save.isPending || value === (patient.allergies ?? '')} onClick={() => { stopSpeech(); save.mutate(); }}>
        {t('action.save')}
      </Button>
    </div>
  );
}

function File({ id, role, onClose }: { id: string; role: Role; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const file = useQuery({ queryKey: ['patient', id], queryFn: () => api.patient(id) });
  const p = file.data?.patient;
  return (
    <Modal title={p?.fullName ?? ''} onClose={onClose}>
      {file.isPending && <Loading />}
      {file.isError && <ErrorState onRetry={() => void file.refetch()} />}
      {p && (editing ? <PatientForm patient={p} onSaved={() => setEditing(false)} /> : (
        <div className="space-y-4">
          <p className="text-muted">{t('patient.file', { no: p.fileNo })}</p>
          <dl className="grid grid-cols-2 gap-3">
            {[
              ['phone', <bdi key="p" dir="ltr">{p.phone}</bdi>],
              ['sex', t(`patient.${p.sex ?? 'unknown'}`)],
              ['birth', p.birthDate ? birthDay(p.birthDate) : t('patient.unknown')],
            ].map(([key, value]) => (
              <div key={key as string}>
                <dt className="text-sm text-muted">{t(`patient.${key as string}`)}</dt>
                <dd className="font-bold">{value}</dd>
              </div>
            ))}
          </dl>
          {role === 'doctor' && <Allergies patient={p} />}
          <PatientHistory id={p.id} role={role} />
          <div className="flex flex-wrap gap-2">
            {role !== 'doctor' && (
              <>
                <Button onClick={() => void navigate('/appointments', { state: { patient: p } })}>{t('appt.new')}</Button>
                <Button variant="quiet" onClick={() => setEditing(true)}>{t('action.edit')}</Button>
              </>
            )}
            {p.whatsappAllowed && (
              <a className="inline-flex min-h-11 items-center px-3 underline" target="_blank" rel="noreferrer"
                href={waLink(p.phone)}>{t('appt.whatsapp')}</a>
            )}
          </div>
        </div>
      ))}
    </Modal>
  );
}

export function PatientsPage({ role }: { role: Role }) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const list = useQuery({ queryKey: ['patients', q, page], queryFn: () => api.patients(q, page) });
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap gap-3">
        <input type="search" className={`${fieldClass} min-w-0 flex-1 basis-56`} aria-label={t('patient.search')}
          placeholder={t('patient.search')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        {role !== 'doctor' && <Button onClick={() => setAdding(true)}>{t('patient.new')}</Button>}
      </Card>
      <Card>
        {list.isPending && <Loading />}
        {list.isError && <ErrorState onRetry={() => void list.refetch()} />}
        {list.data && !list.data.patients.length && <Empty message={t('patient.empty')} />}
        <ul>
          {list.data?.patients.map((p) => (
            <li key={p.id} className="border-b-2 border-dashed border-ground last:border-0">
              <button type="button" onClick={() => setOpen(p.id)}
                className="flex min-h-14 w-full flex-wrap items-center justify-between gap-2 py-2 text-start">
                <span className="font-bold"><bdi>{p.fullName}</bdi></span>
                <span className="text-sm text-muted"><bdi dir="ltr">{p.phone}</bdi></span>
              </button>
            </li>
          ))}
        </ul>
        {(page > 1 || list.data?.hasMore) && (
          <div className="flex justify-between pt-4">
            <Button variant="quiet" disabled={page === 1} onClick={() => setPage(page - 1)}>{t('patient.prev')}</Button>
            <Button variant="quiet" disabled={!list.data?.hasMore} onClick={() => setPage(page + 1)}>{t('patient.next')}</Button>
          </div>
        )}
      </Card>
      {open && <File id={open} role={role} onClose={() => setOpen(null)} />}
      {adding && (
        <Modal title={t('patient.new')} onClose={() => setAdding(false)}>
          <PatientForm onSaved={(p) => { setAdding(false); setOpen(p.id); }} />
        </Modal>
      )}
    </div>
  );
}
