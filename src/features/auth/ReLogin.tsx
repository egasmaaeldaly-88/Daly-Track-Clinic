import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Role } from '../../../shared';
import { api } from '../../api';
import { Button, fieldClass, Problem } from '../../components/ui';

/** Sits above the page, so what was typed stays. Signs back in with the same role. */
export function ReLogin({ role, staffId }: { role: Role; staffId: string | null }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [code, setCode] = useState('');
  const login = useMutation({
    mutationFn: async () => {
      await api.login(code);
      return api.setRole(role === 'doctor' ? { role, staffId: staffId! } : { role });
    },
    onSuccess: (me) => {
      client.setQueryData(['me'], me);
      return client.invalidateQueries();
    },
  });
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-ink/60 p-4">
      <form className="w-full max-w-sm space-y-3 rounded-3xl bg-white p-6"
        onSubmit={(e) => { e.preventDefault(); login.mutate(); }}>
        <p className="font-bold">{t('error.UNAUTHENTICATED')}</p>
        <input type="password" autoFocus className={fieldClass} value={code} onChange={(e) => setCode(e.target.value)} />
        <Problem error={login.error} />
        <Button type="submit" disabled={!code || login.isPending}>{t('login.submit')}</Button>
      </form>
    </div>
  );
}
