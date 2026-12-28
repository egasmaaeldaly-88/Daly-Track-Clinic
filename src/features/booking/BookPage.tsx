import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LIMITS, toE164, type Clinic, type Doctor } from '../../../shared';
import { addDays } from '../../../shared/time';
import { publicApi, RequestError } from '../../api';
import { Brand, Button, ErrorState, Field, fieldClass, LanguageButton, Loading, Problem } from '../../components/ui';
import { localName } from '../../i18n';
import { day, newKey, time, today } from '../../lib/format';
import { TimePicker } from '../appointments/TimePicker';

const choice = 'min-h-14 w-full rounded-full border border-slate-line px-5 text-start font-bold hover:bg-ground';

export function BookPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [date, setDate] = useState(today);
  const [startMin, setStartMin] = useState<number | null>(null);
  const [fullName, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [review, setReview] = useState(false);
  const [timeChosen, setTimeChosen] = useState(false);
  const sent = useRef({ body: '', key: '' });

  const center = useQuery({ queryKey: ['public', 'center'], queryFn: publicApi.center });
  const clinics = useQuery({ queryKey: ['public', 'clinics'], queryFn: publicApi.clinics });
  const list = clinics.data?.clinics ?? [];
  // One clinic: nothing to choose.
  const chosenClinic = clinic ?? (list.length === 1 ? list[0]! : null);
  const doctors = useQuery({
    queryKey: ['public', 'doctors', chosenClinic?.id],
    queryFn: () => publicApi.doctors(chosenClinic!.id),
    enabled: !!chosenClinic,
  });
  const availability = useQuery({
    queryKey: ['public', 'times', chosenClinic?.id, doctor?.id, date],
    queryFn: () => publicApi.availability({ clinicId: chosenClinic!.id, doctorId: doctor!.id, date }),
    enabled: !!chosenClinic && !!doctor,
  });
  const book = useMutation({
    mutationFn: () => {
      const input = { clinicId: chosenClinic!.id, doctorId: doctor!.id, date, startMin: startMin!, fullName, phone };
      const body = JSON.stringify(input);
      if (sent.current.body !== body) sent.current = { body, key: newKey() };
      return publicApi.book(input, sent.current.key);
    },
    onError: (error) => {
      // The time is gone: go back to pick another, with a fresh list.
      if (error instanceof RequestError && (error.code === 'SLOT_TAKEN' || error.code === 'INVALID_SLOT')) {
        setReview(false);
        setTimeChosen(false);
        setStartMin(null);
        void client.invalidateQueries({ queryKey: ['public', 'times'] });
      }
    },
  });

  const done = book.data?.booking;
  const step = done ? 'done' : !chosenClinic ? 'clinic' : !doctor ? 'doctor' : !timeChosen ? 'time' : !review ? 'details' : 'review';
  const valid = fullName.trim().length > 1 && toE164(phone) !== null;
  const back = () => {
    book.reset();
    if (step === 'review') setReview(false);
    else if (step === 'details') setTimeChosen(false);
    else if (step === 'time') { setDoctor(null); setStartMin(null); }
    else if (step === 'doctor') setClinic(null);
  };
  const canBack = !done && step !== 'clinic' && !(step === 'doctor' && list.length === 1);

  let content: ReactNode;
  if (clinics.isError) content = <ErrorState onRetry={() => void clinics.refetch()} />;
  else if (clinics.isPending) content = <Loading />;
  else if (step === 'clinic') content = list.map((c) => (
    <button type="button" key={c.id} className={choice} onClick={() => setClinic(c)}>{localName(c)}</button>
  ));
  else if (step === 'doctor') content = doctors.isPending ? <Loading />
    : doctors.isError ? <ErrorState onRetry={() => void doctors.refetch()} />
      : doctors.data.doctors.map((d) => (
        <button type="button" key={d.id} className={choice} onClick={() => setDoctor(d)}>{localName(d)}</button>
      ));
  else if (step === 'time') content = (
    <>
      <Field label={t('appt.date')}>
        <input type="date" className={fieldClass} value={date} min={today()} max={addDays(today(), LIMITS.publicDaysAhead)}
          onChange={(e) => { if (e.target.value) { setDate(e.target.value); setStartMin(null); book.reset(); } }} />
      </Field>
      <TimePicker query={availability} value={startMin} onPick={(m) => { setStartMin(m); book.reset(); }} />
      <Problem error={book.error} />
      <Button className="w-full" disabled={startMin === null} onClick={() => setTimeChosen(true)}>{t('book.next')}</Button>
    </>
  );
  else if (step === 'details') content = (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (valid) setReview(true); }}>
      <Field label={t('patient.name')}>
        <input className={fieldClass} autoComplete="off" maxLength={100} value={fullName} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={t('patient.phone')}>
        <input type="tel" dir="ltr" autoComplete="off" className={fieldClass} value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>
      <Button type="submit" className="w-full" disabled={!valid}>{t('book.next')}</Button>
    </form>
  );
  else if (step === 'review') content = (
    <>
      <p className="font-bold">{localName(chosenClinic!)}، {localName(doctor!)}</p>
      <p>{day(date)} <bdi dir="ltr">{time(startMin!)}</bdi></p>
      <p><bdi>{fullName}</bdi> <bdi dir="ltr">{toE164(phone)}</bdi></p>
      <Problem error={book.error} />
      <Button className="w-full" disabled={book.isPending} onClick={() => book.mutate()}>{t('appt.book')}</Button>
    </>
  );
  else content = (
    <div role="status" className="space-y-3 text-center">
      <p className="text-muted">{t('book.reference')}</p>
      <p className="rounded-3xl bg-gold-soft py-4 text-3xl font-bold" dir="ltr">{done!.reference}</p>
      <p>{day(done!.date)} <bdi dir="ltr">{time(done!.startMin)}</bdi></p>
      <Button onClick={() => window.location.assign('/book')}>{t('book.again')}</Button>
    </div>
  );

  return (
    <div className="min-h-dvh bg-slate">
      <header className="on-slate flex items-center justify-between gap-3 p-4">
        <Brand />
        <LanguageButton />
      </header>
      <main className="mx-auto min-h-[calc(100dvh-5rem)] max-w-lg space-y-4 rounded-t-[32px] bg-ground p-4">
        <p className="rounded-3xl bg-gold-soft px-5 py-3 text-sm">{t('book.demo')}</p>
        <section className="space-y-3 rounded-[28px] bg-white p-5">
          {center.data && <p className="text-sm text-muted">{localName(center.data.center)}</p>}
          <h1 className="text-2xl font-bold">{step === 'done' ? t('book.done') : t('book.title')}</h1>
          {!done && <h2 className="font-bold">{t(`book.${step}`)}</h2>}
          {content}
          {canBack && <Button variant="quiet" onClick={back}>{t('action.back')}</Button>}
        </section>
        <section className="rounded-[28px] bg-white p-5">
          <h2 className="mb-2 font-bold">{t('faq.title')}</h2>
          {(['account', 'confirm', 'ahead', 'change', 'demo'] as const).map((k) => (
            <details key={k} className="border-b-2 border-dashed border-ground last:border-0">
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">{t(`faq.${k}Q`)}</summary>
              <p className="pb-3 text-sm text-muted">{t(`faq.${k}A`, { days: LIMITS.publicDaysAhead })}</p>
              {k === 'change' && center.data?.center.phone && (
                <p className="pb-3 text-sm"><bdi dir="ltr">{center.data.center.phone}</bdi></p>
              )}
            </details>
          ))}
        </section>
      </main>
    </div>
  );
}
