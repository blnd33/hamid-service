import { useState } from 'react';
import { api, newRequestId, useLoad, useSubmit } from './api.js';
import { Dialog, ErrorNote, Field, FormButtons } from './parts.jsx';

const ACTION = {
  add: { title: 'Add stock', button: 'Add', to: 'Put in section' },
  sell: { title: 'Sell', button: 'Sell', from: 'Sell from section' },
  transfer: { title: 'Transfer', button: 'Transfer', from: 'From section', to: 'To section' },
  remove: { title: 'Remove stock', button: 'Remove', from: 'Remove from section' },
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
    <Dialog title={words.title} onClose={onClose}>
      <form onSubmit={submit}>
        {words.from && (
          <Field label={words.from}>
            <select required value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">Choose a section</option>
              {product.locations.map((l) => (
                <option key={l.sectionId} value={l.sectionId}>
                  {l.section} ({l.quantity} here)
                </option>
              ))}
            </select>
          </Field>
        )}
        {words.to && (
          <Field label={words.to} hint={sections?.length === 0 ? 'No sections yet. The owner can add them on the Sections page.' : null}>
            <select required value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Choose a section</option>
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
        <Field label="Quantity">
          <input type="number" inputMode="numeric" required min="1" max={words.from ? held : 100000} step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </Field>
        <Field label={action === 'remove' ? 'Reason' : 'Note (optional)'} hint={action === 'remove' ? 'For example: cracked, or counted wrong.' : null}>
          <input required={action === 'remove'} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <ErrorNote>{error ?? loadError}</ErrorNote>
        <FormButtons busy={busy} label={words.button} onCancel={onClose} />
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
    <Dialog title={product ? 'Edit window' : 'Add window'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="pair">
          <Field label="Car brand">
            <input required maxLength={80} {...bind('brand')} />
          </Field>
          <Field label="Car model">
            <input required maxLength={80} {...bind('model')} />
          </Field>
          <Field label="Year">
            <input type="number" inputMode="numeric" required min="1900" max="2100" {...bind('year')} />
          </Field>
          <Field label="Window">
            <select {...bind('position')}>
              <option value="front">Front</option>
              <option value="rear">Rear</option>
            </select>
          </Field>
        </div>
        <Field label="Product code">
          <input required maxLength={80} {...bind('code')} />
        </Field>
        <Field label="Variant (optional)" hint="Only if the same car has different windows, like one with a rain sensor.">
          <input maxLength={80} {...bind('variant')} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} label={product ? 'Save changes' : 'Add window'} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
