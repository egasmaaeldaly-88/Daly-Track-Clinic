import { useTranslation } from 'react-i18next';
import { chip, ErrorState, Loading } from '../../components/ui';
import { time } from '../../lib/format';

interface Props {
  query: { data?: { starts: number[] }; isPending: boolean; isError: boolean; refetch: () => unknown };
  value: number | null;
  onPick: (startMin: number) => void;
}

export function TimePicker({ query, value, onPick }: Props) {
  const { t } = useTranslation();
  if (query.isError) return <ErrorState onRetry={() => void query.refetch()} />;
  if (query.isPending || !query.data) return <Loading />;
  if (!query.data.starts.length) return <p className="text-muted">{t('appt.noTimes')}</p>;
  return (
    <div role="group" aria-label={t('appt.pickTime')} className="grid grid-cols-4 gap-2">
      {query.data.starts.map((m) => (
        <button type="button" key={m} dir="ltr" aria-pressed={m === value} className={chip} onClick={() => onPick(m)}>
          {time(m)}
        </button>
      ))}
    </div>
  );
}
