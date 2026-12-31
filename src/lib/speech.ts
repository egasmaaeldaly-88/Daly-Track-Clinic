export type SpeechLang = 'ar-EG' | 'ar-SA' | 'en-US';
export type SpeechError = 'unsupported' | 'denied' | 'no-speech' | 'network' | 'no-mic' | 'language' | 'failed';

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
/** stop() keeps what was already said; abort() discards it. */
export interface SpeechHandle { stop(): void; abort(): void }
type Ctor = new () => Recognition;

// Typed here without the DOM lib: the tests are type-checked with the Worker config.
const g = globalThis as unknown as {
  SpeechRecognition?: Ctor;
  webkitSpeechRecognition?: Ctor;
  document?: { hidden: boolean; addEventListener(type: string, listener: () => void): void };
  addEventListener(type: string, listener: () => void): void;
};
const ctor = (): Ctor | undefined => g.SpeechRecognition ?? g.webkitSpeechRecognition;
export const speechSupported = () => Boolean(ctor());

const ERRORS: Record<string, SpeechError> = {
  'not-allowed': 'denied', 'service-not-allowed': 'denied', 'no-speech': 'no-speech',
  network: 'network', 'audio-capture': 'no-mic', 'language-not-supported': 'language',
};

let stopActive: (() => void) | null = null;
export const stopSpeech = () => stopActive?.();

/** One microphone at a time: starting a new one stops the previous one. */
export function startSpeech(lang: SpeechLang, on: { text(t: string): void; error(e: SpeechError): void; end(): void }): SpeechHandle {
  const none = { stop: () => {}, abort: () => {} };
  stopSpeech();
  const C = ctor();
  if (!C) { on.error('unsupported'); on.end(); return none; }
  const r = new C();
  r.lang = lang;
  r.continuous = false;
  r.interimResults = false;
  let done = false;
  let answered = false; // a result, an error or a user stop
  const finish = () => {
    if (done) return;
    done = true;
    if (stopActive === abort) stopActive = null;
    on.end();
  };
  const abort = () => { if (done) return; answered = true; r.onresult = null; r.abort(); finish(); };
  const stop = () => { if (done) return; answered = true; r.stop(); };
  r.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const result = e.results[i];
      if (result?.isFinal && result[0]) { answered = true; on.text(result[0].transcript.trim()); }
    }
  };
  r.onerror = (e) => { if (e.error !== 'aborted') { answered = true; on.error(ERRORS[e.error] ?? 'failed'); } };
  r.onend = () => { if (!done && !answered) on.error('no-speech'); finish(); };
  stopActive = abort;
  try { r.start(); } catch { on.error('failed'); finish(); }
  return { stop, abort };
}

/** Appends dictated text without erasing, respecting maxLength. */
export const appendText = (current: string, added: string, maxLength: number) =>
  (current && added ? `${current.trimEnd()} ${added}` : current || added).slice(0, maxLength);

const page = g.document;
if (page) {
  page.addEventListener('visibilitychange', () => { if (page.hidden) stopSpeech(); });
  g.addEventListener('pagehide', () => stopSpeech());
}
