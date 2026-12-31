import { useQuery } from '@tanstack/react-query';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { api, visitApi } from '../api';
import { localName } from '../i18n';
import { canShareFile, downloadFile, makePdf, whatsAppUrl } from '../lib/pdf';
import { Button, ErrorState, Loading, Modal } from './ui';

interface Props {
  title: string; clinic: string; blocks: ReactNode[]; fileName: string;
  phone: string; whatsappAllowed: boolean; onClose: () => void;
}
const BODY = 1123 - 96; // A4 page height minus padding, in CSS px

/** One A4 layout for the preview, the print copy and the PDF. */
export function DocumentModal({ title, clinic, blocks, fileName, phone, whatsappAllowed, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const centerQuery = useQuery({ queryKey: ['center'], queryFn: api.center });
  const center = centerQuery.data?.center;
  const measure = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<number[][]>([]);
  const [scale, setScale] = useState(0.4);
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<'idle' | 'working' | 'failed' | 'shareFailed' | 'attach'>('idle');

  const header = (
    <header className="flex items-center justify-between gap-4 border-b-2 border-black pb-3">
      <span className="rounded-2xl bg-slate p-2"><img src="/logo.svg" alt="Daly Track" width={48} height={48} /></span>
      <h1 className="text-xl font-bold">{title}</h1>
      <span className="text-sm">{t('print.demo')}</span>
    </header>
  );
  const footer = center && (
    <footer className="border-t border-black pt-3 text-center text-sm">
      <p className="font-bold">{localName(center)}</p>
      <p>{i18n.language === 'ar' ? center.address_ar : center.address_en}</p>
      <p><bdi dir="ltr">{center.phone}</bdi></p>
    </footer>
  );

  useLayoutEffect(() => {
    let live = true;
    void document.fonts.ready.then(() => {
      const box = measure.current;
      if (!live || !box) return;
      const [head, ...rest] = [...box.children] as HTMLElement[];
      const foot = rest.pop();
      const room = BODY - (head?.offsetHeight ?? 0) - (foot?.offsetHeight ?? 0) - 40;
      const next: number[][] = [[]];
      let used = 0;
      rest.forEach((el, i) => {
        if (used + el.offsetHeight > room && used > 0) { next.push([]); used = 0; }
        next[next.length - 1]!.push(i);
        used += el.offsetHeight;
      });
      setPages(next);
      setScale(Math.min(1, (preview.current?.parentElement?.clientWidth ?? 320) / 794));
      setFile(null);
    });
    return () => { live = false; };
  }, [blocks.length, center, i18n.language]);

  const sheets = pages.map((list, p) => (
    <section key={p} dir={i18n.dir()} className="doc-page flex flex-col bg-white p-12 text-black">
      {header}
      <div className="flex-1">{list.map((i) => <div key={i} className="flow-root">{blocks[i]}</div>)}</div>
      <p className="text-center text-xs">{p + 1} / {pages.length}</p>
      {footer}
    </section>
  ));

  const prepare = async () => {
    setState('working');
    try {
      setFile(await makePdf([...preview.current!.querySelectorAll<HTMLElement>('.doc-page')], fileName));
      setState('idle');
    } catch {
      setState('failed');
    }
  };
  // No await before navigator.share: it must come straight from the tap.
  const share = () => {
    if (!file) return;
    if (!canShareFile(file)) { downloadFile(file); setState('attach'); return; }
    navigator.share({ files: [file] }).catch((e: Error) => { if (e.name !== 'AbortError') setState('shareFailed'); });
  };

  return (
    <Modal title={title} onClose={onClose}>
      {centerQuery.isError && <ErrorState onRetry={() => void centerQuery.refetch()} />}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={!center || !pages.length} onClick={() => window.print()}>{t('doc.print')}</Button>
        <Button disabled={!center || !pages.length || state === 'working'} onClick={() => void prepare()}>{t('doc.prepare')}</Button>
        <Button disabled={!file} onClick={share}>{t('doc.share')}</Button>
        <Button variant="quiet" disabled={!file} onClick={() => file && downloadFile(file)}>{t('doc.download')}</Button>
        <a className="inline-flex min-h-11 items-center underline" target="_blank" rel="noreferrer"
          href={whatsAppUrl(whatsappAllowed ? phone : null, t('doc.waText', { clinic }))}>{t('doc.whatsapp')}</a>
      </div>
      <p role="status" className="my-2 text-sm">
        {state === 'idle' ? file && t('doc.ready') : t(`doc.${state}`)}
      </p>
      <div className="overflow-hidden border border-slate-line">
        <div style={{ height: pages.length * 1123 * scale }}>
          <div ref={preview} style={{ width: 794, transform: `scale(${scale})`, transformOrigin: i18n.dir() === 'rtl' ? 'top right' : 'top left' }}>{sheets}</div>
        </div>
      </div>
      {createPortal(<>
        <div ref={measure} aria-hidden dir={i18n.dir()} className="pointer-events-none invisible absolute top-0 w-[698px] print:hidden" style={{ insetInlineStart: -9999 }}>
          <div>{header}</div>
          {blocks.map((b, i) => <div key={i} className="flow-root">{b}</div>)}
          <div>{footer}</div>
        </div>
        <div className="print-sheet">{sheets}</div>
      </>, document.body)}
    </Modal>
  );
}

/** Shows only the fields the prescription endpoint returns. */
export function PrescriptionModal({ appointmentId, onClose }: { appointmentId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ['prescription', appointmentId], queryFn: () => visitApi.prescription(appointmentId), gcTime: 0,
  });
  const rx = query.data;
  if (!rx) {
    return <Modal title={t('visit.rx')} onClose={onClose}>{query.isError ? <ErrorState onRetry={() => void query.refetch()} /> : <Loading />}</Modal>;
  }
  const blocks = [
    <p key="who" className="my-4 flex flex-wrap justify-between gap-2">
      <strong><bdi>{rx.patientName}</bdi></strong><span>{localName(rx.doctor)}</span><bdi dir="ltr">{rx.date}</bdi>
    </p>,
    ...rx.medicines.map((d, i) => (
      <div key={i} className="border-b border-slate-line py-2">
        <strong>{i + 1}. <bdi>{d.name}</bdi></strong>
        <p>{(['dose', 'frequency', 'duration'] as const).filter((k) => d[k]).map((k) => `${t(`visit.${k}`)}: ${d[k]}`).join(' · ')}</p>
      </div>
    )),
  ];
  return (
    <DocumentModal title={localName(rx.clinic)} clinic={localName(rx.clinic)} blocks={blocks}
      fileName={`prescription-${rx.date}.pdf`} phone={rx.phone} whatsappAllowed={rx.whatsappAllowed} onClose={onClose} />
  );
}
