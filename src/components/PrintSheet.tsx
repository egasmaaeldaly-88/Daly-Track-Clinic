import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { localName } from '../i18n';

/** Outside #root and hidden on screen. Printing shows this alone (see styles.css). */
export function PrintSheet({ title, badge, children }: { title: string; badge: string; children: ReactNode }) {
  const { i18n } = useTranslation();
  const center = useQuery({ queryKey: ['center'], queryFn: api.center }).data?.center;
  const address = center && (i18n.language === 'ar' ? center.address_ar : center.address_en);
  return createPortal(
    <div className="print-sheet">
      <header className="flex items-center justify-between gap-4 border-b-2 border-slate pb-3">
        <span className="rounded-2xl bg-slate p-2"><img src="/logo.svg" alt="Daly Track" width={48} height={48} /></span>
        <h1 className="text-xl font-bold">{title}</h1>
        <span className="rounded-full border border-slate px-3 py-1 text-sm">{badge}</span>
      </header>
      {children}
      {center && (
        <footer className="mt-6 border-t border-slate pt-3 text-center text-sm">
          <p className="font-bold">{localName(center)}</p>
          {address && <p>{address}</p>}
          {center.phone && <p><bdi dir="ltr">{center.phone}</bdi></p>}
        </footer>
      )}
    </div>,
    document.body,
  );
}
