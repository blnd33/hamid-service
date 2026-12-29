import { errorMessage, LOCALES, translate } from '../locales/index.js';

const saved = () => {
  try {
    return localStorage.getItem('language');
  } catch {
    return null; // Storage can be blocked; the device language still works.
  }
};
let lang = saved() ?? (navigator.language.startsWith('ar') ? 'ar' : 'en');
if (!(lang in LOCALES)) lang = 'en';

const applyToPage = () => {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
};
applyToPage();

export const language = () => lang;
export const t = (key, values) => translate(lang, key, values);
export const errorText = ({ code, values, error } = {}) => {
  if (!code) return error ?? t('error.unknown');
  return errorMessage(lang, code, values?.amount === undefined ? values : { ...values, amount: money(values.amount) });
};
export const dateTime = (value) => new Intl.DateTimeFormat(LOCALES[lang], { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

/** A calendar day such as 2026-12-29, or a month such as 2026-12. */
export const dayText = (value) => {
  const [y, m, d] = value.split('-').map(Number);
  return new Intl.DateTimeFormat(LOCALES[lang], d ? { dateStyle: 'medium' } : { year: 'numeric', month: 'long' }).format(new Date(y, m - 1, d ?? 1));
};

let currency = '';
export const setCurrency = (code) => (currency = code);
/** Money is kept in hundredths; the decimals only show when there are some. */
export const money = (amount) =>
  new Intl.NumberFormat(LOCALES[lang], { ...(currency && { style: 'currency', currency }), minimumFractionDigits: amount % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(amount / 100);

/** Switches between Arabic and English and remembers it on this device. */
export function setLanguage(next) {
  lang = next;
  try {
    localStorage.setItem('language', next);
  } catch {
    // Not remembered, but still switched.
  }
  applyToPage();
}
