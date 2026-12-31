import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import { canShareFile, downloadFile, makePdf, whatsAppUrl } from '../src/lib/pdf';
import { appendText, speechSupported, startSpeech, stopSpeech, type SpeechError, type SpeechLang } from '../src/lib/speech';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const log = (line: string) => { $('log').textContent += `${new Date().toLocaleTimeString('en-GB')} ${line}\n`; };

const MESSAGES: Record<SpeechError, string> = {
  unsupported: 'المتصفح لا يدعم الإدخال الصوتي. اكتب يدويًا.',
  denied: 'تم رفض إذن الميكروفون أو خدمة الإملاء. فعّلها من الإعدادات أو اكتب يدويًا.',
  'no-speech': 'لم نسمع كلامًا. حاول مرة أخرى.',
  network: 'انقطع الاتصال بخدمة الصوت. حاول لاحقًا أو اكتب يدويًا.',
  'no-mic': 'لا يوجد ميكروفون متاح.',
  language: 'هذه اللغة غير مدعومة في المتصفح.',
  failed: 'تعذر الإدخال الصوتي. اكتب يدويًا.',
};

for (const [label, max] of [['الشكوى', 2000], ['اسم الدواء', 80]] as const) {
  const box = document.createElement('div');
  box.innerHTML = `<p>${label}</p><textarea maxlength="${max}" aria-label="${label}"></textarea>
    <button type="button" aria-pressed="false">ميكروفون</button>
    <small>قد يعالج مزود المتصفح الصوت خارج الجهاز. لا نحفظ تسجيلات.</small><small role="status"></small>`;
  $('fields').append(box);
  const area = box.querySelector('textarea')!;
  const button = box.querySelector('button')!;
  const note = box.querySelector<HTMLElement>('[role=status]')!;
  const listening = (on: boolean) => {
    button.setAttribute('aria-pressed', String(on));
    button.textContent = on ? 'إيقاف (يستمع الآن)' : 'ميكروفون';
  };
  button.onclick = () => {
    if (button.getAttribute('aria-pressed') === 'true') { stopSpeech(); return; }
    const lang = $<HTMLSelectElement>('lang').value as SpeechLang;
    stopSpeech();
    note.textContent = '';
    listening(true);
    log(`mic start ${lang} ${label}`);
    startSpeech(lang, {
      text: (t) => { area.value = appendText(area.value, t, max); log(`mic result ${lang}: ${t}`); },
      error: (e) => { note.textContent = MESSAGES[e]; log(`mic error ${e}`); },
      end: () => { listening(false); log('mic end'); },
    });
  };
}

function render(): void {
  const rx = $<HTMLSelectElement>('kind').value === 'rx';
  const total = Number($<HTMLSelectElement>('rows').value);
  const perPage = 14;
  const count = Math.ceil(total / perPage);
  const head = rx ? ['الدواء', 'الجرعة', 'التكرار', 'المدة'] : ['الخدمة', 'الكمية', 'السعر'];
  const row = (n: number) => (rx
    ? [`دواء تجريبي ${n} Test 500mg`, 'قرص واحد', 'كل ١٢ ساعة', '٥ أيام']
    : [`خدمة تجريبية رقم ${n}`, '1', '100.00 ج.م']);
  const cells = (tag: string, values: string[]) => `<tr>${values.map((v) => `<${tag}>${v}</${tag}>`).join('')}</tr>`;
  $('pages').innerHTML = Array.from({ length: count }, (_, p) => {
    const rows = Array.from({ length: Math.min(perPage, total - p * perPage) }, (_, i) => cells('td', row(p * perPage + i + 1)));
    return `<section class="a4" dir="rtl" lang="ar"><h2>عيادة تجريبية</h2>
      <p>${rx ? 'روشتة' : 'فاتورة'} — مريض وهمي — 2026-12-29</p>
      <table>${cells('th', head)}${rows.join('')}</table>
      ${rx ? '' : '<p>ملاحظات: بدون معلومات طبية.</p>'}
      <p>صفحة ${p + 1} من ${count}، هاتف وعنوان تجريبيان</p></section>`;
  }).join('');
  fit();
}

function fit(): void {
  const scale = Math.min(1, $('frame').clientWidth / 794);
  $('pages').style.transform = `scale(${scale})`;
  $('frame').style.height = `${$('pages').offsetHeight * scale}px`;
}

let file: File | null = null;
let version = 0;
const ready = (next: File | null) => {
  file = next;
  $<HTMLButtonElement>('share').disabled = !next;
  $<HTMLButtonElement>('save').disabled = !next;
};
const reset = () => { version++; ready(null); $('status').textContent = ''; render(); };
$('kind').onchange = reset;
$('rows').onchange = reset;

$('make').onclick = async () => {
  const button = $<HTMLButtonElement>('make');
  const current = version;
  button.disabled = true;
  ready(null);
  $('status').textContent = 'جارٍ تجهيز الملف…';
  const started = performance.now();
  try {
    const name = `${$<HTMLSelectElement>('kind').value === 'rx' ? 'prescription' : 'invoice'}-2026-12-29.pdf`;
    const made = await makePdf([...document.querySelectorAll<HTMLElement>('.a4')], name);
    if (current !== version) return;
    ready(made);
    $('status').textContent = 'الملف جاهز. نزّله وافتحه للتأكد من العربي.';
    log(`pdf ok ${name} ${Math.round(made.size / 1024)}KB ${Math.round(performance.now() - started)}ms canShare=${canShareFile(made)}`);
  } catch (error) {
    $('status').textContent = 'تعذر تجهيز الملف. انسخ السجل وأرسله.';
    log(`pdf error ${String(error)}`);
  } finally {
    button.disabled = false;
  }
};

// No await before navigator.share: iOS requires the call to come directly from the tap.
$('share').onclick = () => {
  if (!file) return;
  if (!canShareFile(file)) {
    downloadFile(file);
    $('status').textContent = 'المشاركة المباشرة غير مدعومة. تم تنزيل الملف: أرفقه يدويًا من واتساب.';
    log('share unsupported, downloaded');
    return;
  }
  navigator.share({ files: [file] }).then(
    () => log('share resolved'),
    (error: Error) => {
      log(`share ${error.name}: ${error.message}`);
      if (error.name !== 'AbortError') $('status').textContent = 'تعذرت المشاركة. استخدم «تنزيل» ثم أرفق الملف.';
    },
  );
};
$('save').onclick = () => { if (file) { downloadFile(file); log('download requested'); } };
$('wa').onclick = () => {
  window.open(whatsAppUrl($<HTMLInputElement>('phone').value || null, 'مرحبًا، من عيادة تجريبية.'), '_blank', 'noopener');
  log('whatsapp opened');
};
$('copy').onclick = () => {
  navigator.clipboard.writeText($('log').textContent ?? '').then(
    () => { $('copy').textContent = 'تم النسخ'; },
    () => { $('copy').textContent = 'انسخ النص يدويًا'; },
  );
};

window.addEventListener('resize', fit);
log(`UA ${navigator.userAgent}`);
log(`speech=${speechSupported()} standalone=${matchMedia('(display-mode: standalone)').matches}`);
render();
void document.fonts.ready.then(fit);
