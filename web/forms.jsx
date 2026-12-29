import { ArrowRightFromLine, ArrowRightToLine, Barcode, Calendar, Car, Hash, Pencil, Plus, StickyNote, Tag, Tags } from 'lucide-react';
import { useState } from 'react';
import { BRANDS, findBrand } from '../locales/brands.js';
import { normalize } from '../locales/normalize.js';
import { api, newRequestId, useLoad, useSubmit } from './api.js';
import { language, t } from './i18n.js';
import { ACTION_ICON, BrandLogo, Dialog, ErrorNote, Field, FormButtons, NumberInput, GlassIcon, carName } from './parts.jsx';
import { notify } from './toasts.jsx';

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
    const place = (id) => (sections ?? []).find((s) => s.id === Number(id))?.name ?? product.locations.find((l) => l.sectionId === Number(id))?.section ?? '';
    notify({
      icon: ACTION_ICON[action],
      title: t(`move.${action}`, { n: Number(quantity), from: place(from), to: place(to) }),
      text: carName(product),
      // Adding stock never needs a warning, even if the count is still small.
      warning: action === 'add' || action === 'transfer' ? null : { out: t('stock.nowOut'), low: t('stock.onlyLeft', { count: updated.total }) }[updated.level],
    });
    onDone(updated);
  });

  return (
    <Dialog icon={ACTION_ICON[action]} title={words.title()} onClose={onClose}>
      <form onSubmit={submit}>
        {words.from && (
          <Field icon={ArrowRightFromLine} label={t('action.fromLabel')}>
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
          <Field icon={ArrowRightToLine} label={t('action.toLabel')} hint={sections?.length === 0 ? t('action.noSections') : null}>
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
        <Field icon={Hash} label={t('product.quantity')}>
          <NumberInput min={1} max={(words.from && held) || 100000} value={quantity} onChange={setQuantity} />
        </Field>
        <Field icon={StickyNote} label={action === 'remove' ? t('action.reason') : t('action.note')} hint={action === 'remove' ? t('action.reasonHint') : null}>
          <input required={action === 'remove'} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <ErrorNote>{error ?? loadError}</ErrorNote>
        <FormButtons busy={busy} icon={ACTION_ICON[action]} label={words.button()} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

/** Type a brand in either language, or tap its logo. */
function BrandPicker({ value, onChange }) {
  const chosen = findBrand(value);
  const typed = normalize(value.trim());
  const matches = chosen ? [chosen] : BRANDS.filter((b) => [b.en, b.ar, ...b.also].some((name) => normalize(name).startsWith(typed)));
  return (
    <>
      <Field icon={Tag} label={t('product.brand')} hint={chosen ? null : t('product.brandHint')}>
        <input required maxLength={80} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
      </Field>
      {matches.length > 0 && (
        <ul className="picker" aria-label={t('product.brand')}>
          {matches.map((b) => (
            <li key={b.key}>
              <button type="button" aria-pressed={b === chosen} onClick={() => onChange(b === chosen ? '' : b[language()])}>
                <BrandLogo brand={b.en} />
                {b[language()]}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function ProductDialog({ product, onClose, onDone }) {
  const [values, setValues] = useState(product ?? { brand: '', model: '', year: '', position: 'front', variant: '', code: '' });
  const bind = (name) => ({ value: values[name], onChange: (e) => setValues({ ...values, [name]: e.target.value }) });
  const { submit, busy, error } = useSubmit(async () => {
    const { code, brand, model, year, position, variant } = values;
    const saved = await api(product ? `/products/${product.id}` : '/products', {
        method: product ? 'PUT' : 'POST',
        body: { code, brand, model, year: Number(year), position, variant },
      });
    notify({ title: product ? t('toast.saved') : t('toast.added'), text: carName(saved) });
    onDone(saved);
  });
  return (
    <Dialog icon={product ? Pencil : Plus} title={product ? t('product.edit') : t('product.add')} onClose={onClose}>
      <form onSubmit={submit}>
        <BrandPicker value={values.brand} onChange={(brand) => setValues({ ...values, brand })} />
        <div className="pair">
          <Field icon={Car} label={t('product.model')}>
            <input required maxLength={80} {...bind('model')} />
          </Field>
          <Field icon={Calendar} label={t('product.year')}>
            <NumberInput min={1900} max={2100} value={String(values.year)} onChange={(year) => setValues({ ...values, year })} />
          </Field>
        </div>
        <fieldset className="positions">
          <legend>{t('product.window')}</legend>
          {['front', 'rear'].map((position) => (
            <label key={position}>
              <input type="radio" name="position" value={position} checked={values.position === position} onChange={() => setValues({ ...values, position })} />
              <GlassIcon position={position} />
              {position === 'front' ? t('position.front') : t('position.rear')}
            </label>
          ))}
        </fieldset>
        <Field icon={Barcode} label={t('product.code')}>
          <input required maxLength={80} {...bind('code')} />
        </Field>
        <Field icon={Tags} label={t('product.variant')} hint={t('product.variantHint')}>
          <input maxLength={80} {...bind('variant')} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} icon={product ? undefined : Plus} label={product ? t('form.save') : t('product.add')} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
