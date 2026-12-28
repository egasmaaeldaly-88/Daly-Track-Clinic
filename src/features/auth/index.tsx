import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ROLES, type Role } from '../../../shared';
import { api, RequestError } from '../../api';
import { Brand, Button, ErrorState, fieldClass, LanguageButton, Loading } from '../../components/ui';
import { localName } from '../../i18n';

function Gate({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh grid-rows-[auto_1fr] bg-slate md:grid-cols-2 md:grid-rows-1">
      <div className="on-slate p-6 md:self-center md:justify-self-center md:p-12">
        <Brand />
      </div>
      <div className="flex flex-col justify-center rounded-t-[32px] bg-ground p-4 md:rounded-none md:rounded-s-[32px] md:p-12">
        <div className="mx-auto w-full max-w-md space-y-5 rounded-[28px] bg-white p-6 md:p-8">
          <h1 className="text-2xl font-bold">{title}</h1>
          {children}
          <LanguageButton />
        </div>
      </div>
    </main>
  );
}

export function LoginPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [code, setCode] = useState('');
  const login = useMutation({ mutationFn: api.login, onSuccess: (me) => client.setQueryData(['me'], me) });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (code) login.mutate(code);
  };
  const wrong = login.error instanceof RequestError && login.error.code === 'INVALID_CODE';
  return (
    <Gate title={t('login.title')}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block space-y-1">
          <span className="text-sm font-bold">{t('login.code')}</span>
          <input type="password" dir="ltr" autoComplete="off" className={fieldClass}
            value={code} onChange={(e) => setCode(e.target.value)} />
        </label>
        {login.isError && <ErrorState message={wrong ? t('error.INVALID_CODE') : undefined} />}
        <Button type="submit" className="w-full" disabled={!code || login.isPending}>{t('login.submit')}</Button>
      </form>
      <p className="text-sm text-muted">{t('login.notice')}</p>
    </Gate>
  );
}

export function RolePage({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [role, setRole] = useState<Role>('owner');
  const [staffId, setStaffId] = useState('');
  const doctors = useQuery({ queryKey: ['doctors'], queryFn: api.doctors, enabled: role === 'doctor' });
  const save = useMutation({
    mutationFn: api.setRole,
    onSuccess: (me) => {
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      client.setQueryData(['me'], me);
      onDone();
    },
  });
  return (
    <Gate title={t('role.title')}>
      <fieldset className="grid gap-2">
        <legend className="sr-only">{t('role.title')}</legend>
        {ROLES.map((r) => (
          <label key={r} className="flex min-h-11 items-center gap-3 rounded-full border border-slate-line px-5 has-checked:border-slate has-checked:bg-ground has-checked:font-bold">
            <input type="radio" name="role" className="accent-slate" checked={role === r} onChange={() => setRole(r)} />
            {t(`role.${r}`)}
          </label>
        ))}
      </fieldset>
      {role === 'doctor' && doctors.isPending && <Loading />}
      {role === 'doctor' && doctors.isError && <ErrorState onRetry={() => void doctors.refetch()} />}
      {role === 'doctor' && doctors.data && (
        <select aria-label={t('role.pickDoctor')} className={fieldClass} value={staffId}
          onChange={(e) => setStaffId(e.target.value)}>
          <option value="">{t('role.pickDoctor')}</option>
          {doctors.data.doctors.map((d) => <option key={d.id} value={d.id}>{localName(d)}</option>)}
        </select>
      )}
      {save.isError && <ErrorState />}
      <Button className="w-full" disabled={save.isPending || (role === 'doctor' && !staffId)}
        onClick={() => save.mutate(role === 'doctor' ? { role, staffId } : { role })}>
        {t('role.continue')}
      </Button>
    </Gate>
  );
}
