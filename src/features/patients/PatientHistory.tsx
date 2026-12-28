import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { Role } from '../../../shared';
import { patientAppointments, visitApi } from '../../api';
import { ErrorState, Loading } from '../../components/ui';
import { localName } from '../../i18n';
import { time } from '../../lib/format';

export function PatientHistory({ id, role }: { id: string; role: Role }) {
  const { t } = useTranslation();
  const appts = useQuery({ queryKey: ['patient-appointments', id, role], queryFn: () => patientAppointments(id), gcTime: 0 });
  const visits = useQuery({
    queryKey: ['history', id], queryFn: () => visitApi.history(id), enabled: role === 'doctor', gcTime: 0,
  });
  return (
    <div className="space-y-3 text-sm">
      <h3 className="font-bold">{t('nav.appointments')}</h3>
      {appts.isPending && <Loading />}
      {(appts.isError || visits.isError) && <ErrorState />}
      {appts.data?.appointments.map((a) => (
        <p key={a.id}><bdi dir="ltr">{a.date} {time(a.startMin)}</bdi> · {localName(a)} · {t(`status.${a.status}`)}</p>
      ))}
      {role === 'doctor' && (
        <>
          <h3 className="font-bold">{t('visit.history')}</h3>
          {visits.data?.visits.filter((v) => v.state === 'completed').map((v) => (
            <div key={v.id}>
              <strong dir="ltr">{v.date}</strong>
              <p>{v.diagnosis || v.complaint}</p>
              <p className="text-muted">{v.treatment}</p>
              <p className="text-muted">{v.prescription.map((d) => d.name).join('، ')}</p>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
