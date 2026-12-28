import type { Clinic, Role } from '../../../shared';
import { Dashboard } from '../dashboard/Dashboard';
import { Today } from './Today';

export function Home({ clinics, role }: { clinics: Clinic[]; role: Role }) {
  const key = clinics.map((c) => c.id).join();
  return (
    <div className="space-y-5">
      {role === 'owner' && <Dashboard key={`dash-${key}`} clinics={clinics} clinicId={clinics.length === 1 ? clinics[0]!.id : undefined} />}
      {/* key: an open dialog must not survive a change of clinic */}
      <Today key={key} clinics={clinics} role={role} />
    </div>
  );
}
