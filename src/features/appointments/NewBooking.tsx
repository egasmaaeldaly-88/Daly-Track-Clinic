import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Clinic, Doctor } from '../../../shared';
import { Button, Modal } from '../../components/ui';
import { localName } from '../../i18n';
import { BookingDialog, type Draft } from './BookingDialog';

interface Props { groups: { clinic: Clinic; doctors: Doctor[] }[]; draft: Draft; onClose: () => void }

/** With all clinics shown, a new booking first asks which clinic it is for. */
export function NewBooking({ groups, draft, onClose }: Props) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState('');
  const wanted = draft.move?.clinicId ?? draft.clinicId ?? (groups.length === 1 ? groups[0]!.clinic.id : picked);
  const group = groups.find((g) => g.clinic.id === wanted);
  if (group?.doctors.length) {
    return <BookingDialog clinicId={group.clinic.id} doctors={group.doctors} draft={draft} onClose={onClose} />;
  }
  return (
    <Modal title={t('appt.new')} onClose={onClose}>
      <p className="mb-3">{t('clinic.choose')}</p>
      <div className="flex flex-wrap gap-2">
        {groups.map((g) => (
          <Button key={g.clinic.id} variant="quiet" onClick={() => setPicked(g.clinic.id)}>{localName(g.clinic)}</Button>
        ))}
      </div>
    </Modal>
  );
}
