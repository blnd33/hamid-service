import ar from './ar.js';
import en from './en.js';

const MESSAGES = { en, ar };
// Western digits in both languages, to match product codes and years.
export const LOCALES = { en: 'en', ar: 'ar-u-nu-latn' };
export const CURRENCIES = ['IQD', 'USD', 'EUR', 'SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'JOD', 'SYP', 'LBP', 'EGP', 'TRY', 'IRR'];
const plurals = Object.fromEntries(Object.entries(LOCALES).map(([lang, locale]) => [lang, new Intl.PluralRules(locale)]));
const numbers = Object.fromEntries(Object.entries(LOCALES).map(([lang, locale]) => [lang, new Intl.NumberFormat(locale)]));

/** Fills in a message. Numbers are formatted; `count` also picks the plural form. */
export function translate(lang, key, values = {}) {
  let message = MESSAGES[lang][key];
  if (typeof message === 'object') message = message[plurals[lang].select(values.count)] ?? message.other;
  return message.replace(/\{(\w+)\}/g, (placeholder, name) => {
    const value = values[name];
    if (value === undefined) return placeholder;
    if (typeof value === 'number') return numbers[lang].format(value);
    // Isolation marks stop a Latin name from reordering the Arabic around it.
    return lang === 'ar' ? `\u2068${value}\u2069` : value;
  });
}

/** The message for an error code. A `field` value is itself the name of a form field. */
export function errorMessage(lang, code, values = {}) {
  const field = values.field && translate(lang, `field.${values.field}`);
  // Amounts travel in hundredths. The website sends them here already written out.
  const amount = typeof values.amount === 'number' ? values.amount / 100 : values.amount;
  return translate(lang, `error.${code}`, { ...values, field, amount });
}
