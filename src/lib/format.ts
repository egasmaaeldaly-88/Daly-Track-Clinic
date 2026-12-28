import { DEMO_TIMEZONE } from '../../shared';
import { localNow } from '../../shared/time';
import i18n from '../i18n';

export const today = () => localNow(DEMO_TIMEZONE).date;
export const time = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const day = (date: string) =>
  new Intl.DateTimeFormat(i18n.language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
export const waLink = (phone: string) => `https://wa.me/${phone.replace(/\D/g, '')}`;
/** Works on plain http too (testing from a phone on the LAN), unlike crypto.randomUUID. */
export const newKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
export const birthDay = (date: string) =>
  new Intl.DateTimeFormat(i18n.language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
