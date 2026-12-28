import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { RequestError } from '../../api';
import { useTranslation } from 'react-i18next';

const VARIANTS = {
  primary: 'bg-gold font-bold text-ink hover:brightness-95',
  quiet: 'bg-ground text-ink hover:brightness-95',
};
export function Button({ variant = 'primary', className = '', ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS }) {
  return (
    <button
      type="button"
      className={`min-h-11 rounded-full px-5 text-sm disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

export const fieldClass = 'min-h-12 w-full rounded-full border border-slate-line bg-white px-5 text-ink';

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <section className={`rounded-3xl bg-white p-6 ${className}`}>{children}</section>
);

export function Loading() {
  const { t } = useTranslation();
  return <p role="status" className="p-6 text-muted">{t('state.loading')}</p>;
}
export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="space-y-3 p-2 text-danger">
      <p>{message ?? t('error.generic')}</p>
      {onRetry && <Button variant="quiet" onClick={onRetry}>{t('state.retry')}</Button>}
    </div>
  );
}
export const Empty = ({ message }: { message: string }) => <p className="p-6 text-muted">{message}</p>;

export function LanguageButton() {
  const { t, i18n } = useTranslation();
  const next = i18n.language === 'ar' ? 'en' : 'ar';
  return (
    <Button variant="quiet" lang={next} onClick={() => void i18n.changeLanguage(next)}>
      {t('language')}
    </Button>
  );
}

export const Brand = () => (
  <span className="flex items-center gap-3 text-xl font-bold text-white" dir="ltr">
    <img src="/logo.svg" alt="" width={48} height={48} />
    Daly Track
  </span>
);

export const UserAvatar = () => (
  <span className="grid size-19 place-items-center rounded-full border-3 border-gold bg-ground">
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="stroke-slate">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
    </svg>
  </span>
);

/** Native dialog: focus stays inside, Escape closes, the page behind is inert. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={heading} onClose={onClose}
      className="m-auto max-h-[90dvh] w-[min(32rem,calc(100%-1.5rem))] overflow-y-auto rounded-[28px] bg-white p-5 text-ink backdrop:bg-ink/50 md:p-7">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={heading} className="text-lg font-bold">{title}</h2>
        <Button variant="quiet" onClick={onClose}>{t('action.close')}</Button>
      </div>
      {children}
    </dialog>
  );
}

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block space-y-1">
    <span className="text-sm font-bold">{label}</span>
    {children}
  </label>
);

/** A failed request, in words for its error code. */
export function Problem({ error }: { error: unknown }) {
  const { t, i18n } = useTranslation();
  if (!error) return null;
  const code = error instanceof RequestError ? error.code : 'generic';
  return <p role="alert" className="text-danger">{t(i18n.exists(`error.${code}`) ? `error.${code}` : 'error.generic')}</p>;
}

export const chip =
  'min-h-11 rounded-full bg-ground px-4 text-sm aria-pressed:bg-slate aria-pressed:font-bold aria-pressed:text-white';
