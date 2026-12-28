import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui';

export function ComingSoon({ section }: { section: string }) {
  const { t } = useTranslation();
  return (
    <Card>
      <h2 className="text-lg font-bold">{t(`nav.${section}`)}</h2>
      <p className="my-3 w-fit rounded-full bg-gold-soft px-4 py-1 text-sm">{t('soon.title')}</p>
      <p className="text-muted">{t('soon.body')}</p>
    </Card>
  );
}
