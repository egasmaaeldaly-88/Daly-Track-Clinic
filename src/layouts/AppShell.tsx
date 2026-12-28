import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CalendarDays, ChartColumn, Ellipsis, House, Receipt, Settings, Stethoscope, Users } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Route, Routes, useLocation } from 'react-router';
import type { Role } from '../../shared';
import { api } from '../api';
import { Brand, Button, Empty, ErrorState, LanguageButton, Loading, UserAvatar } from '../components/ui';
import { Home } from '../features/clinics/Home';
import { AppointmentsPage } from '../features/appointments/AppointmentsPage';
import { ComingSoon } from '../features/coming-soon/ComingSoon';
import { SettingsPage } from '../features/settings/SettingsPage';
import { PatientsPage } from '../features/patients/PatientsPage';
import { VisitPage } from '../features/visits/VisitPage';
import { BillingPage, InvoicePage } from '../features/billing/Billing';
import { mayLeave } from '../lib/unsaved';
import { localName } from '../i18n';

const SECTIONS = ['patients', 'appointments', 'visits', 'billing', 'reports', 'assistant', 'settings'] as const;
const ICONS = {
  home: House, patients: Users, appointments: CalendarDays, visits: Stethoscope,
  billing: Receipt, reports: ChartColumn, assistant: Bot, settings: Settings,
};
// Display only; the Worker is what enforces access.
const HIDDEN: Record<Role, readonly string[]> = {
  // visits is opened from an appointment row, so it has no menu entry.
  owner: ['visits'],
  doctor: ['visits', 'billing', 'reports', 'settings'],
  receptionist: ['visits', 'reports', 'settings'],
};

interface Props { role: Role; staffId: string | null; onSwitchRole: () => void }

export function AppShell({ role, staffId, onSwitchRole }: Props) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [more, setMore] = useState(false);
  const [picked, setPicked] = useState('');
  const clinics = useQuery({ queryKey: ['clinics'], queryFn: api.clinics });
  const logout = useMutation({ mutationFn: api.logout, onSuccess: () => client.resetQueries() });
  // Only a doctor session is tied to a person; other roles show the role alone.
  const doctors = useQuery({ queryKey: ['doctors'], queryFn: api.doctors, enabled: role === 'doctor' });
  const doctor = doctors.data?.doctors.find((d) => d.id === staffId);
  const list = clinics.data?.clinics ?? [];
  // Owner and reception start on all clinics; a doctor always works in one.
  const canAll = role !== 'doctor' && list.length > 1;
  const clinic = list.find((c) => c.id === picked) ?? (canAll ? undefined : list[0]);
  const shown = clinic ? [clinic] : list;
  const sections = SECTIONS.filter((s) => !HIDDEN[role].includes(s));

  const items = ['home' as const, ...sections];
  const { pathname } = useLocation();
  const active = items.findIndex((s) => pathname === (s === 'home' ? '/' : `/${s}`));

  const [main, rest] = [items.slice(0, 3), items.slice(3)];
  const tab = 'flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-xs';
  const link = (s: (typeof items)[number], className: string) => {
    const Icon = ICONS[s];
    return (
      <NavLink key={s} to={s === 'home' ? '/' : `/${s}`} end onClick={() => setMore(false)}
        className={({ isActive }) => `${className} ${isActive ? 'bg-ground font-bold text-ink' : ''}`}>
        <Icon size={20} aria-hidden="true" className="text-gold" />
        {t(`nav.${s}`)}
      </NavLink>
    );
  };

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[13rem_1fr] lg:grid-cols-[16rem_1fr]">
      <aside className="on-slate bg-slate text-white md:min-h-dvh">
        <div className="flex items-center justify-between p-4 md:px-6 md:pt-6">
          <Brand />
          <span className="text-sm md:hidden">
            {role === 'doctor' && doctor ? localName(doctor) : t(`role.${role}`)}
          </span>
        </div>
        <div className="hidden pb-4 md:block">
          <div className="flex flex-col items-center gap-1 border-b border-white/10 py-5 text-center">
            <UserAvatar />
            {role === 'doctor' && doctor && <strong className="mt-2">{localName(doctor)}</strong>}
            <span className="text-sm">{t(`role.${role}`)}</span>
          </div>
          <nav className="relative mt-6 space-y-1">
            {active >= 0 && (
              // One shared tab that slides to the selected item (48px item + 4px gap).
              <span aria-hidden="true" className="nav-tab" style={{ transform: `translateY(${active * 52}px)` }} />
            )}
            {items.map((s) => {
              const Icon = ICONS[s];
              return (
                <NavLink key={s} to={s === 'home' ? '/' : `/${s}`} end
                  className={({ isActive }) =>
                    `relative ms-3 flex h-12 items-center gap-4 rounded-s-full px-5 transition-colors ${isActive ? 'font-bold text-ink' : 'hover:text-gold-soft'}`}>
                  <Icon size={20} aria-hidden="true" className="text-gold" />
                  {t(`nav.${s}`)}
                </NavLink>
              );
            })}
          </nav>
        </div>
      </aside>
      <div className="min-w-0 space-y-5 p-4 md:p-7">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-[32px] bg-white p-5">
          {shown.length > 0 && <h1 className="text-2xl font-bold">{clinic ? localName(clinic) : t('clinic.all')}</h1>}
          {list.length > 1 && (
            <div role="group" aria-label={t('clinic.label')} className="flex flex-wrap gap-1 rounded-3xl bg-ground p-1">
              {[...(canAll ? [{ id: '', label: t('clinic.all') }] : []), ...list.map((c) => ({ id: c.id, label: localName(c) }))].map((c) => (
                <button type="button" key={c.id} aria-pressed={c.id === (clinic?.id ?? '')} onClick={() => setPicked(c.id)}
                  className="min-h-11 rounded-full px-5 text-sm transition-colors aria-pressed:bg-slate aria-pressed:font-bold aria-pressed:text-white">
                  {c.label}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="quiet" onClick={() => mayLeave(t('visit.leave')) && onSwitchRole()}>{t('role.switch')}</Button>
            <LanguageButton />
            <Button variant="quiet" disabled={logout.isPending} onClick={() => mayLeave(t('visit.leave')) && logout.mutate()}>{t('logout')}</Button>
          </div>
        </header>
        <main className="pb-24 md:pb-0">
          {logout.isError && <ErrorState />}
          {clinics.isPending && <Loading />}
          {clinics.isError && <ErrorState onRetry={() => void clinics.refetch()} />}
          {clinics.data && !list.length && <Empty message={t('clinic.empty')} />}
          {shown.length > 0 && (
            <Routes>
              <Route path="/" element={<Home clinics={shown} role={role} />} />
              {sections.map((s) => (
                <Route key={s} path={s} element={
                  s === 'patients' ? <PatientsPage role={role} />
                    : s === 'appointments' ? <AppointmentsPage key={clinic?.id ?? 'all'} clinics={shown} role={role} />
                      : s === 'billing' ? <BillingPage key={clinic?.id ?? 'all'} clinicId={clinic?.id} />
                        : s === 'settings' ? <SettingsPage clinic={shown[0]!} />
                          : <ComingSoon section={s} />
                } />
              ))}
              {role === 'doctor' && <Route path="/visit/:id" element={<VisitPage />} />}
              {role !== 'doctor' && <Route path="/billing/:id" element={<InvoicePage />} />}
              <Route path="*" element={<Empty message={t('error.notFound')} />} />
            </Routes>
          )}
        </main>
      </div>
      <nav className="on-slate fixed inset-x-0 bottom-0 z-10 bg-slate pb-[env(safe-area-inset-bottom)] text-white md:hidden">
        {more && (
          <div id="more" className="grid grid-cols-2 gap-1 border-b border-white/10 p-2">
            {rest.map((s) => link(s, 'flex min-h-12 items-center gap-3 rounded-full px-4'))}
          </div>
        )}
        <div className="flex">
          {main.map((s) => link(s, tab))}
          {rest.length > 0 && (
            <button type="button" className={tab} aria-expanded={more} aria-controls="more" onClick={() => setMore(!more)}>
              <Ellipsis size={20} aria-hidden="true" className="text-gold" />
              {t('nav.more')}
            </button>
          )}
        </div>
      </nav>
    </div>
  );
}
