import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { startSpeech, type SpeechError, type SpeechHandle, type SpeechLang } from '../lib/speech';

export function useVoiceLang() {
  const { i18n } = useTranslation();
  // Follows the interface language until the user picks one.
  const [picked, setLang] = useState<SpeechLang | null>(null);
  return [picked ?? (i18n.language === 'ar' ? 'ar-EG' : 'en-US'), setLang] as const;
}

export function VoiceLang({ value, onChange }: { value: SpeechLang; onChange(lang: SpeechLang): void }) {
  const { t } = useTranslation();
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      {t('voice.lang')}
      <select className="min-h-11 rounded-full border border-slate-line px-3" value={value}
        onChange={(e) => onChange(e.target.value as SpeechLang)}>
        <option value="ar-EG">عربي (مصر)</option>
        <option value="ar-SA">عربي (السعودية)</option>
        <option value="en-US">English</option>
      </select>
    </label>
  );
}

export function VoiceNotice() {
  const { t } = useTranslation();
  return <span className="text-sm text-muted">{t('voice.notice')}</span>;
}

export function Mic({ lang, label, onText }: { lang: SpeechLang; label: string; onText(text: string): void }) {
  const { t } = useTranslation();
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<SpeechError | null>(null);
  const session = useRef<SpeechHandle | null>(null);
  // The result arrives later: always call the handler from the latest render.
  const handler = useRef(onText);
  useEffect(() => { handler.current = onText; });
  useEffect(() => () => session.current?.abort(), []);
  const toggle = () => {
    if (listening) { session.current?.stop(); return; }
    setError(null);
    setListening(true);
    session.current = startSpeech(lang, {
      text: (text) => handler.current(text),
      error: setError,
      end: () => setListening(false),
    });
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" aria-pressed={listening} aria-label={`${t(listening ? 'voice.stop' : 'voice.mic')}: ${label}`}
        className={`min-h-11 min-w-11 rounded-full ${listening ? 'bg-danger text-white' : ''}`} onClick={toggle}>
        <span aria-hidden>{listening ? '■' : '🎤'}</span>
      </button>
      <span role="status" className="text-sm">{listening ? t('voice.listening') : error && t(`voice.${error}`)}</span>
    </span>
  );
}
