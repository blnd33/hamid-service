import { useState } from 'react';
import { api, newRequestId, useLoad, useSubmit } from './api.js';
import { t } from './i18n.js';
import { Dialog, ErrorNote, Field, FormButtons, NumberInput } from './parts.jsx';

const ACTION = {
  add: { title: () => t('action.addTitle'), button: () => t('action.add'), to: true },
  sell: { title: () => t('action.sellTitle'), button: () => t('action.sell'), from: true },
  transfer: { title: () => t('action.transferTitle'), button: () => t('action.transfer'), from: true, to: true },
  remove: { title: () => t('action.removeTitle'), button: () => t('action.remove'), from: true },
};

export function StockDialog({ product, action, fromSectionId, onClose, onDone }) {
  const words = ACTION[action];
  const { data: sections, error: loadError } = useLoad('/sections');
  const [from, setFrom] = useState(fromSectionId ?? '');
  const [to, setTo] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [note, setNote] = useState('');
  // One id for this dialog, so pressing again after a lost connection is not counted twice.
  const [requestId] = useState(newRequestId);
  const held = product.locations.find((l) => l.sectionId === Number(from))?.quantity;

  const { submit, busy, error } = useSubmit(async () => {
    const updated = await api(`/products/${product.id}/stock`, {
      method: 'POST',
      body: {
        action,
        quantity: Number(quantity),
        fromSectionId: words.from ? Number(from) : undefined,
        toSectionId: words.to ? Number(to) : undefined,
        note,
        requestId,
      },
    });
    onDone(updated);
  });

  return (
    <Dialog title={words.title()} onClose={onClose}>
      <form onSubmit={submit}>
        {words.from && (
          <Field label={t('action.fromLabel')}>
            <select required value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">{t('action.choose')}</option>
              {product.locations.map((l) => (
                <option key={l.sectionId} value={l.sectionId}>
                  {t('action.here', { section: l.section, count: l.quantity })}
                </option>
              ))}
            </select>
          </Field>
        )}
        {words.to && (
          <Field label={t('action.toLabel')} hint={sections?.length === 0 ? t('action.noSections') : null}>
            <select required value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">{t('action.choose')}</option>
              {sections
                ?.filter((s) => !words.from || s.id !== Number(from))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </Field>
        )}
        <Field label={t('product.quantity')}>
          <NumberInput min={1} max={(words.from && held) || 100000} value={quantity} onChange={setQuantity} />
        </Field>
        <Field label={action === 'remove' ? t('action.reason') : t('action.note')} hint={action === 'remove' ? t('action.reasonHint') : null}>
          <input required={action === 'remove'} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <ErrorNote>{error ?? loadError}</ErrorNote>
        <FormButtons busy={busy} label={words.button()} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

export function ProductDialog({ product, onClose, onDone }) {
  const [values, setValues] = useState(product ?? { brand: '', model: '', year: '', position: 'front', variant: '', code: '' });
  const bind = (name) => ({ value: values[name], onChange: (e) => setValues({ ...values, [name]: e.target.value }) });
  const { submit, busy, error } = useSubmit(async () => {
    const { code, brand, model, year, position, variant } = values;
    onDone(
      await api(product ? `/products/${product.id}` : '/products', {
        method: product ? 'PUT' : 'POST',
        body: { code, brand, model, year: Number(year), position, variant },
      }),
    );
  });
  return (
    <Dialog title={product ? t('product.edit') : t('product.add')} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="pair">
          <Field label={t('product.brand')}>
            <input required maxLength={80} {...bind('brand')} />
          </Field>
          <Field label={t('product.model')}>
            <input required maxLength={80} {...bind('model')} />
          </Field>
          <Field label={t('product.year')}>
            <NumberInput min={1900} max={2100} value={String(values.year)} onChange={(year) => setValues({ ...values, year })} />
          </Field>
          <Field label={t('product.window')}>
            <select {...bind('position')}>
              <option value="front">{t('position.front')}</option>
              <option value="rear">{t('position.rear')}</option>
            </select>
          </Field>
        </div>
        <Field label={t('product.code')}>
          <input required maxLength={80} {...bind('code')} />
        </Field>
        <Field label={t('product.variant')} hint={t('product.variantHint')}>
          <input maxLength={80} {...bind('variant')} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} label={product ? t('form.save') : t('product.add')} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
