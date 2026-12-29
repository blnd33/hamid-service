import { Phone, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, useLoad } from './api.js';
import { money, t } from './i18n.js';
import { Field } from './parts.jsx';

export const NO_CUSTOMER = { id: null, name: '', phone: '' };

/** Picks a customer by name or phone, or takes a new one. */
export function CustomerField({ value, onChange, required }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(value.name.trim()), 120);
    return () => clearTimeout(timer);
  }, [value.name]);
  const { data } = useLoad(value.id || !query ? null : `/customers?q=${encodeURIComponent(query)}`);
  const matches = value.id || !value.name.trim() ? [] : (data?.items.slice(0, 5) ?? []);
  const isNew = !value.id && value.name.trim();
  const label = t('sale.customer');
  const pick = (c) => onChange({ id: c.id, name: c.name, phone: c.phone });
  const onKeyDown = (e) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && matches.length) {
      e.preventDefault();
      setActive((a) => (e.key === 'ArrowDown' ? (a + 1) % matches.length : a <= 0 ? matches.length - 1 : a - 1));
    }
    if (e.key === 'Enter' && isNew) {
      // Enter chooses a name here. It must never finish the sale for a half-typed customer.
      e.preventDefault();
      const chosen = matches[active] ?? (matches.length === 1 && query === value.name.trim() ? matches[0] : null);
      if (chosen) pick(chosen);
    }
  };
  return (
    <>
      <Field icon={UserRound} label={required ? label : t('optional', { label })} hint={isNew ? t(matches.length ? 'customer.pick' : 'customer.new') : null}>
        <input required={required} maxLength={80} autoComplete="off" placeholder={t('customer.find')} value={value.name} onKeyDown={onKeyDown} aria-activedescendant={matches[active] ? `customer-${matches[active].id}` : undefined} onChange={(e) => {
          setActive(-1);
          onChange({ ...NO_CUSTOMER, phone: value.id ? '' : value.phone, name: e.target.value });
        }} />
      </Field>
      {matches.length > 0 && (
        <ul className="choices" aria-label={label}>
          {matches.map((c, i) => (
            <li key={c.id}>
              <button type="button" id={`customer-${c.id}`} className={i === active ? 'on' : undefined} onClick={() => pick(c)}>
                <UserRound />
                <bdi>{c.name}</bdi> <bdi className="quiet">{c.phone}</bdi>
                {c.balance > 0 && <span className="owes">{t('customer.owes', { amount: money(c.balance) })}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {isNew && (
        <Field icon={Phone} label={t('optional', { label: t('customer.phone') })}>
          <input type="tel" maxLength={40} autoComplete="off" value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} />
        </Field>
      )}
    </>
  );
}

/** Saves a new customer first, and remembers it, so trying again does not add them twice. */
export async function customerId(value, onChange) {
  if (value.id) return value.id;
  if (!value.name.trim()) return undefined;
  const made = await api('/customers', { method: 'POST', body: { name: value.name, phone: value.phone, reuse: true } });
  onChange({ id: made.id, name: made.name, phone: made.phone });
  return made.id;
}
