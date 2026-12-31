import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { PAYMENT_METHODS, type PaymentMethod } from '../../../shared';
import { billingApi, type Invoice } from '../../api';
import { DocumentModal } from '../../components/Documents';
import { Mic, useVoiceLang, VoiceLang, VoiceNotice } from '../../components/Voice';
import { appendText, stopSpeech } from '../../lib/speech';
import { Button, Card, Empty, ErrorState, Field, fieldClass, Loading, Modal, Problem } from '../../components/ui';
import { localName } from '../../i18n';

function useMoney() {
  const { i18n } = useTranslation();
  return (minor: number, currency: string) =>
    new Intl.NumberFormat(i18n.language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-EG', { style: 'currency', currency }).format(minor / 100);
}

export function BillingPage({ clinicId }: { clinicId?: string }) {
  const { t } = useTranslation();
  const money = useMoney();
  const [page, setPage] = useState(1);
  const list = useQuery({ queryKey: ['invoices', clinicId, page], queryFn: () => billingApi.list({ clinicId, page }) });
  return (
    <Card>
      {list.isPending && <Loading />}
      {list.isError && <ErrorState onRetry={() => void list.refetch()} />}
      {list.data && !list.data.invoices.length && <Empty message={t('bill.empty')} />}
      <ul>
        {list.data?.invoices.map((i) => (
          <li key={i.id} className="border-b-2 border-dashed border-ground last:border-0">
            <Link to={`/billing/${i.id}`} className="flex min-h-14 flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <strong>#{i.number}</strong> <bdi>{i.patientName}</bdi>
                {/* Numbers repeat between clinics, so name the clinic when all are listed. */}
                {!clinicId && <span className="block text-sm text-muted">{localName({ name_ar: i.clinicNameAr, name_en: i.clinicNameEn })}</span>}
              </span>
              <span className="text-sm">{money(i.totalMinor, i.currency)} · {t(`bill.${i.status}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {(page > 1 || list.data?.hasMore) && (
        <div className="flex justify-between pt-4">
          <Button variant="quiet" disabled={page === 1} onClick={() => setPage(page - 1)}>{t('patient.prev')}</Button>
          <Button variant="quiet" disabled={!list.data?.hasMore} onClick={() => setPage(page + 1)}>{t('patient.next')}</Button>
        </div>
      )}
    </Card>
  );
}

function Sums({ invoice }: { invoice: Invoice }) {
  const { t } = useTranslation();
  const money = useMoney();
  const row = 'flex justify-between gap-3 py-1';
  return (
    <div>
      {invoice.lines.map((l) => (
        <p key={l.lineNo} className={row}>
          <span>{localName(l)} × {l.qty}</span><span>{money(l.totalMinor, invoice.currency)}</span>
        </p>
      ))}
      <hr className="my-2" />
      {(['taxMinor', 'totalMinor', 'paidMinor', 'balanceMinor'] as const).map((k) => (
        <p key={k} className={row}><strong>{t(`bill.${k}`)}</strong><span>{money(invoice[k], invoice.currency)}</span></p>
      ))}
    </div>
  );
}

function Pay({ invoice }: { invoice: Invoice }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [amount, setAmount] = useState(String(invoice.balanceMinor / 100));
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const amountMinor = Math.round(Number(amount) * 100);
  // The same attempt sent again keeps its key; a changed one gets a new key.
  const key = useMemo(() => crypto.randomUUID(), [amountMinor, method, invoice.paidMinor]);
  const pay = useMutation({
    mutationFn: () => billingApi.pay(invoice.id, { amountMinor, method }, key),
    onSuccess: (data) => {
      client.setQueryData(['invoice', invoice.id], data);
      setAmount(String(data.invoice.balanceMinor / 100));
      return client.invalidateQueries({ queryKey: ['invoices'] });
    },
  });
  return (
    <div className="space-y-3">
      <Field label={t('bill.amount')}>
        <input className={fieldClass} type="number" min="0.01" step="0.01" dir="ltr" value={amount}
          onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field label={t('bill.method')}>
        <select className={fieldClass} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
          {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(`bill.${m}`)}</option>)}
        </select>
      </Field>
      <Problem error={pay.error} />
      <Button disabled={pay.isPending || !(amountMinor > 0)} onClick={() => pay.mutate()}>{t('bill.pay')}</Button>
    </div>
  );
}

export function InvoicePage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const [preview, setPreview] = useState(false);
  const query = useQuery({ queryKey: ['invoice', id], queryFn: () => billingApi.get(id) });
  const invoice = query.data?.invoice;
  if (!invoice) return query.isError ? <ErrorState onRetry={() => void query.refetch()} /> : <Loading />;
  const clinic = localName({ name_ar: invoice.clinicNameAr, name_en: invoice.clinicNameEn });
  const head = <p className="my-3">#{invoice.number} · <bdi>{invoice.patientName}</bdi> · <bdi dir="ltr">{invoice.createdOn}</bdi></p>;
  return (
    <Card className="max-w-2xl space-y-4">
      {head}
      <p className="text-sm text-muted">{t('bill.notTax')} · {t('bill.simulated')}</p>
      <Sums invoice={invoice} />
      {invoice.balanceMinor > 0 && <Pay key={invoice.paidMinor} invoice={invoice} />}
      {invoice.notes && <p className="whitespace-pre-wrap">{invoice.notes}</p>}
      <Button variant="quiet" onClick={() => setPreview(true)}>{t('doc.preview')}</Button>
      {preview && (
        <DocumentModal title={clinic} clinic={clinic} fileName={`invoice-${invoice.number}.pdf`} phone={invoice.phone}
          whatsappAllowed={invoice.whatsappAllowed} onClose={() => setPreview(false)}
          blocks={[
            <div key="head">{head}<p className="mb-3 font-bold">{t('bill.notTax')} · {t('bill.simulated')}</p></div>,
            <Sums key="sums" invoice={invoice} />,
            ...(invoice.notes ? [<p key="notes" className="whitespace-pre-wrap break-words pt-3">{invoice.notes}</p>] : []),
          ]} />
      )}
    </Card>
  );
}

/** From a completed appointment: opens its invoice, or makes one. */
export function BillModal({ clinicId, appointmentId, onClose }: { clinicId: string; appointmentId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [qty, setQty] = useState<Record<string, number>>({});
  const existing = useQuery({
    queryKey: ['invoices', 'of', appointmentId], queryFn: () => billingApi.list({ appointmentId }), gcTime: 0,
  });
  const services = useQuery({ queryKey: ['services', clinicId], queryFn: () => billingApi.services(clinicId) });
  const [notes, setNotes] = useState('');
  const [lang, setLang] = useVoiceLang();
  const [key] = useState(() => crypto.randomUUID());
  const create = useMutation({
    mutationFn: () => billingApi.create({
      clinicId, appointmentId, notes,
      services: Object.entries(qty).filter(([, n]) => n > 0).map(([serviceId, n]) => ({ serviceId, qty: n })),
    }, key),
    onSuccess: () => client.invalidateQueries({ queryKey: ['invoices'] }),
  });
  const invoice = create.data?.invoice ?? existing.data?.invoices[0];
  return (
    <Modal title={t('bill.make')} onClose={onClose}>
      {existing.isPending && <Loading />}
      {(existing.isError || services.isError) && <ErrorState />}
      {invoice ? (
        <Link className="underline" to={`/billing/${invoice.id}`}>{t('bill.view', { no: invoice.number })}</Link>
      ) : existing.data && (
        <div className="space-y-3">
          <p>{t('bill.fee')}</p>
          {services.data?.services.map((s) => (
            <Field key={s.id} label={localName(s)}>
              <input className={fieldClass} type="number" min={0} max={20} value={qty[s.id] ?? 0}
                onChange={(e) => setQty({ ...qty, [s.id]: Math.min(20, Math.max(0, Math.trunc(Number(e.target.value)))) })} />
            </Field>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="bill-notes" className="font-bold">{t('bill.notes')}</label>
            <Mic lang={lang} label={t('bill.notes')} onText={(text) => setNotes((v) => appendText(v, text, 500))} />
            <VoiceLang value={lang} onChange={setLang} />
            <VoiceNotice />
          </div>
          <textarea id="bill-notes" className="min-h-20 w-full rounded-3xl border border-slate-line p-4" maxLength={500}
            value={notes} onChange={(e) => setNotes(e.target.value)} />
          <p className="text-sm text-muted">{t('bill.noMedical')}</p>
          <Problem error={create.error} />
          <Button disabled={create.isPending} onClick={() => { stopSpeech(); create.mutate(); }}>{t('bill.make')}</Button>
        </div>
      )}
    </Modal>
  );
}
