import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toE164 } from '../../../shared';
import { api, type Patient } from '../../api';
import { Button, Field, fieldClass, Problem } from '../../components/ui';

export function PatientForm({ patient, onSaved }: { patient?: Patient; onSaved: (p: Patient) => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [fullName, setName] = useState(patient?.fullName ?? '');
  const [phone, setPhone] = useState(patient?.phone ?? '');
  const [sex, setSex] = useState<string>(patient?.sex ?? '');
  const [birthDate, setBirth] = useState(patient?.birthDate ?? '');
  const save = useMutation({
    mutationFn: () => api.savePatient(
      { fullName, phone, sex: (sex || null) as Patient['sex'], birthDate: birthDate || null }, patient?.id,
    ),
    onSuccess: async ({ patient: saved }) => {
      await client.invalidateQueries({ queryKey: ['patients'] });
      client.setQueryData(['patient', saved.id], { patient: saved });
      onSaved(saved);
    },
  });
  const valid = fullName.trim().length > 1 && toE164(phone) !== null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (valid && !save.isPending) save.mutate();
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label={t('patient.name')}>
        <input className={fieldClass} value={fullName} maxLength={100} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={t('patient.phone')}>
        <input type="tel" dir="ltr" className={fieldClass} value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>
      <Field label={t('patient.sex')}>
        <select className={fieldClass} value={sex} onChange={(e) => setSex(e.target.value)}>
          <option value="">{t('patient.unknown')}</option>
          <option value="female">{t('patient.female')}</option>
          <option value="male">{t('patient.male')}</option>
        </select>
      </Field>
      <Field label={t('patient.birth')}>
        <input type="date" className={fieldClass} value={birthDate} onChange={(e) => setBirth(e.target.value)} />
      </Field>
      <Problem error={save.error} />
      <Button type="submit" className="w-full" disabled={!valid || save.isPending}>{t('action.save')}</Button>
    </form>
  );
}
