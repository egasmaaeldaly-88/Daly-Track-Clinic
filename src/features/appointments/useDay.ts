import { useQueries, useQuery } from '@tanstack/react-query';
import type { Clinic } from '../../../shared';
import { api } from '../../api';

/** A day's appointments for one clinic, or all of them, refreshed every 30 seconds while the page is visible. */
export function useDay(date: string, clinics: Clinic[]) {
  const only = clinics.length === 1 ? clinics[0]!.id : undefined;
  const appointments = useQuery({
    queryKey: ['appointments', date, only ?? 'all'],
    queryFn: () => api.appointments(date, only),
    refetchInterval: 30_000,
  });
  const lists = useQueries({
    queries: clinics.map((c) => ({ queryKey: ['doctors', c.id], queryFn: () => api.clinicDoctors(c.id) })),
  });
  const groups = clinics.map((clinic, i) => ({ clinic, doctors: lists[i]?.data?.doctors ?? [] }));
  // A doctor may work in both clinics.
  const doctors = [...new Map(groups.flatMap((g) => g.doctors).map((d) => [d.id, d])).values()];
  return { appointments, groups, doctors };
}
