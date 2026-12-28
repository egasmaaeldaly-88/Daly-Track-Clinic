import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { Named } from '../../shared';
import ar from './ar.json';
import en from './en.json';

const KEY = 'daly.lang';
const stored = () => {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
};

function apply(lang: string) {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
}

i18n.on('languageChanged', apply);
void i18n.use(initReactI18next).init({
  lng: stored(),
  fallbackLng: 'ar',
  resources: { ar: { translation: ar }, en: { translation: en } },
  interpolation: { escapeValue: false },
});

export const localName = (item: Pick<Named, 'name_ar' | 'name_en'>) => (i18n.language === 'ar' ? item.name_ar : item.name_en);
export default i18n;
