import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation } from 'react-router';
import { api, RequestError } from '../api';
import { ErrorState, Loading } from '../components/ui';
import { LoginPage, RolePage } from '../features/auth';
import { ReLogin } from '../features/auth/ReLogin';
import { BookPage } from '../features/booking/BookPage';
import { AppShell } from '../layouts/AppShell';

export function App() {
  // The booking page is public: it never asks for a staff session.
  return useLocation().pathname === '/book' ? <BookPage /> : <Staff />;
}

function Staff() {
  const [switching, setSwitching] = useState(false);
  const me = useQuery({ queryKey: ['me'], queryFn: api.me });
  if (me.isPending) return <Loading />;
  const expired = me.error instanceof RequestError && me.error.status === 401;
  if (expired && !me.data?.role) return <LoginPage />;
  if (!me.data) return <ErrorState onRetry={() => void me.refetch()} />;
  if (!me.data.role || switching) return <RolePage onDone={() => setSwitching(false)} />;
  return (
    <>
      <AppShell role={me.data.role} staffId={me.data.staffId} onSwitchRole={() => setSwitching(true)} />
      {expired && <ReLogin role={me.data.role} staffId={me.data.staffId} />}
    </>
  );
}
