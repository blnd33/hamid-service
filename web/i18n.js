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
  return errorMessage(lang, code, values);
};
export const dateTime = (value) => new Intl.DateTimeFormat(LOCALES[lang], { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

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
