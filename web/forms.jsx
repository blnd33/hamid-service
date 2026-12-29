import { ArrowRightFromLine, ArrowRightToLine, Banknote, Barcode, Bookmark, Calendar, Car, Hash, MapPin, Palette, Pencil, Plus, Settings2, StickyNote, Tag, Tags, Trash2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { BRANDS, findBrand } from '../locales/brands.js';
import { normalize } from '../locales/normalize.js';
import { CORNERS, FEATURES, NEEDS_CORNER, POSITIONS, TINTS } from '../locales/glass.js';
import { api, newRequestId, useLoad, useSubmit } from './api.js';
import { CustomerField, NO_CUSTOMER, customerId } from './CustomerField.jsx';
import { language, money, t } from './i18n.js';
import { ACTION_ICON, BrandLogo, Dialog, ErrorNote, Field, FormButtons, GlassIcon, MoneyInput, NumberInput, carName, fromAmount, toAmount, useIsOwner } from './parts.jsx';
import { notify } from './toasts.jsx';

const ACTION = {
  add: { title: () => t('action.addTitle'), button: () => t('action.add'), to: true },
  sell: { title: () => t('action.sellTitle'), button: () => t('action.sell'), from: true },
  transfer: { title: () => t('action.transferTitle'), button: () => t('action.transfer'), from: true, to: true },
  remove: { title: () => t('action.removeTitle'), button: () => t('action.remove'), from: true },
};

/** Chooses the section that pieces go into. */
export function SectionSelect({ value, onChange, except }) {
  const { data: sections, error } = useLoad('/sections');
  return (
    <>
      <Field icon={ArrowRightToLine} label={t('action.toLabel')} hint={sections?.length === 0 ? t('action.noSections') : null}>
        <select required value={value} onChange={(e) => onChange(e.target.value, e.target.selectedOptions[0].text)}>
          <option value="">{t('action.choose')}</option>
          {sections
            ?.filter((s) => s.id !== except)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </select>
      </Field>
      <ErrorNote>{error}</ErrorNote>
    </>
  );
}

const lowWarning = (p) => ({ out: t('stock.nowOut'), low: t('stock.onlyLeft', { count: p.total }) })[p.level];

export function StockDialog({ product, action, fromSectionId, reservation, onClose, onDone }) {
  const words = ACTION[action];
  const selling = action === 'sell';
  const [from, setFrom] = useState(fromSectionId ?? (product.locations.length === 1 ? product.locations[0].sectionId : ''));
  const [to, setTo] = useState({ id: '', name: '' });
  const [quantity, setQuantity] = useState(String(reservation?.quantity ?? 1));
  const [note, setNote] = useState('');
  const [price, setPrice] = useState(fromAmount(product.price));
  const [customer, setCustomer] = useState(reservation ? { id: reservation.customerId, name: reservation.customer, phone: '' } : NO_CUSTOMER);
  const [paid, setPaid] = useState(null); // Null follows the total until someone types.
  // One id for this dialog, so pressing again after a lost connection is not counted twice.
  const [requestId] = useState(newRequestId);
  const source = product.locations.find((l) => l.sectionId === Number(from));
  const total = (toAmount(price) ?? 0) * Number(quantity);
  const hasCustomer = Boolean(customer.id || customer.name.trim());
  const unpaid = hasCustomer && paid !== null ? total - (toAmount(paid) ?? 0) : 0;

  const { submit, busy, error } = useSubmit(async () => {
    const sale = selling && {
      unitPrice: toAmount(price),
      customerId: await customerId(customer, setCustomer),
      paid: hasCustomer && paid !== null ? (toAmount(paid) ?? 0) : undefined,
      reservationId: reservation?.id,
    };
    const updated = await api(`/products/${product.id}/stock`, {
      method: 'POST',
      body: { action, quantity: Number(quantity), fromSectionId: words.from ? Number(from) : undefined, toSectionId: words.to ? Number(to.id) : undefined, note, requestId, ...sale },
    });
    notify({
      icon: ACTION_ICON[action],
      title: t(`move.${action}`, { n: Number(quantity), from: source?.section, to: to.name }),
      text: carName(product),
      // Adding or moving stock never needs a warning, even if the count is still small.
      warning: words.to ? null : lowWarning(updated),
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
        {words.to && <SectionSelect value={to.id} onChange={(id, name) => setTo({ id, name })} except={words.from ? Number(from) : null} />}
        <div className={selling ? 'pair' : undefined}>
          <Field icon={Hash} label={t('product.quantity')}>
            <NumberInput min={1} max={(words.from && source?.quantity) || 100000} value={quantity} onChange={setQuantity} />
          </Field>
          {selling && (
            <Field icon={Banknote} label={t('sale.unitPrice')}>
              <MoneyInput value={price} onChange={setPrice} />
            </Field>
          )}
        </div>
        {selling && (
          <>
            {total > 0 && (
              <p className="sum">
                {t('sale.total')} <b>{money(total)}</b>
              </p>
            )}
            {reservation ? <p className="sum">{t('sale.to', { name: reservation.customer })}</p> : <CustomerField value={customer} onChange={setCustomer} />}
            {hasCustomer && total > 0 && (
              <Field icon={Banknote} label={t('sale.paid')} hint={unpaid > 0 ? t('sale.unpaid', { amount: money(unpaid), name: customer.name }) : null}>
                <MoneyInput value={paid ?? fromAmount(total)} onChange={setPaid} />
              </Field>
            )}
          </>
        )}
        <Field icon={StickyNote} label={action === 'remove' ? t('action.reason') : t('action.note')} hint={action === 'remove' ? t('action.reasonHint') : null}>
          <input required={action === 'remove'} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} icon={ACTION_ICON[action]} label={words.button()} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

/** Takes back all or part of one sale. */
export function ReturnDialog({ sale, onClose, onDone }) {
  const left = sale.quantity - sale.returned;
  const [quantity, setQuantity] = useState(String(left));
  const [to, setTo] = useState({ id: '', name: '' });
  const [refund, setRefund] = useState(null);
  const [note, setNote] = useState('');
  const [requestId] = useState(newRequestId);
  const { data: customer } = useLoad(sale.customerId ? `/customers/${sale.customerId}` : null);
  const value = (sale.unitPrice ?? 0) * Number(quantity);
  const usual = Math.max(0, value - Math.max(0, customer?.balance ?? 0));
  const { submit, busy, error } = useSubmit(async () => {
    const updated = await api(`/products/${sale.productId}/stock`, {
      method: 'POST',
      body: { action: 'return', saleId: sale.id, quantity: Number(quantity), toSectionId: Number(to.id), refund: sale.customerId && refund !== null ? (toAmount(refund) ?? 0) : undefined, note, requestId },
    });
    notify({ icon: Undo2, title: t('move.return', { n: Number(quantity), to: to.name }), text: carName(sale) });
    onDone(updated);
  });
  return (
    <Dialog icon={Undo2} title={t('return.title')} onClose={onClose}>
      <p>
        <bdi>{carName(sale)}</bdi>
      </p>
      <form onSubmit={submit}>
        <Field icon={Hash} label={t('product.quantity')}>
          <NumberInput min={1} max={left} value={quantity} onChange={setQuantity} />
        </Field>
        <SectionSelect value={to.id} onChange={(id, name) => setTo({ id, name })} />
        {value > 0 && !sale.customerId && (
          <p className="sum">
            {t('return.refund')} <b>{money(value)}</b>
          </p>
        )}
        {value > 0 && customer && (
          <Field icon={Banknote} label={t('return.refund')} hint={t('return.refundHint')}>
            <MoneyInput value={refund ?? fromAmount(usual)} onChange={setRefund} />
          </Field>
        )}
        <Field icon={StickyNote} label={t('action.note')}>
          <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy || Boolean(sale.customerId && !customer)} icon={Undo2} label={t('return.button')} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

export function ReserveDialog({ product, onClose, onDone }) {
  const [customer, setCustomer] = useState(NO_CUSTOMER);
  const [quantity, setQuantity] = useState('1');
  const [until, setUntil] = useState('');
  const [note, setNote] = useState('');
  const [requestId] = useState(newRequestId);
  const { submit, busy, error } = useSubmit(async () => {
    const id = await customerId(customer, setCustomer);
    await api('/reservations', { method: 'POST', body: { productId: product.id, customerId: id, quantity: Number(quantity), until, note, requestId } });
    notify({ icon: Bookmark, title: t('toast.reserved'), text: carName(product) });
    onDone();
  });
  return (
    <Dialog icon={Bookmark} title={t('reserve.title')} onClose={onClose}>
      <form onSubmit={submit}>
        <CustomerField required value={customer} onChange={setCustomer} />
        <Field icon={Hash} label={t('product.quantity')}>
          <NumberInput min={1} max={Math.max(1, product.total - product.reserved)} value={quantity} onChange={setQuantity} />
        </Field>
        <Field icon={Calendar} label={t('reserve.until')} hint={t('reserve.untilHint')}>
          <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
        </Field>
        <Field icon={StickyNote} label={t('action.note')}>
          <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} icon={Bookmark} label={t('reserve.button')} onCancel={onClose} />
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

const Years = ({ value, onChange }) => (
  <>
    <Field icon={Calendar} label={t('product.yearFrom')}>
      <NumberInput min={1900} max={2100} value={String(value.year)} onChange={(year) => onChange({ year })} />
    </Field>
    <Field icon={Calendar} label={t('product.yearTo')} hint={t('product.yearToHint')}>
      <NumberInput required={false} min={Number(value.year) || 1900} max={2100} value={String(value.yearTo)} onChange={(yearTo) => onChange({ yearTo })} />
    </Field>
  </>
);

const NEW_CAR = { brand: '', model: '', year: '', yearTo: '' };
const toCar = ({ brand, model, year, yearTo }) => ({ brand, model, year: Number(year), yearTo: yearTo === '' ? undefined : Number(yearTo) });
const fromCar = (car) => ({ ...car, yearTo: car.yearTo === car.year ? '' : car.yearTo });

export function ProductDialog({ product, onClose, onDone }) {
  const isOwner = useIsOwner();
  const [values, setValues] = useState(() =>
    product
      ? { ...fromCar(product), cars: product.cars.map(fromCar), price: fromAmount(product.price), cost: fromAmount(product.cost) }
      : { ...NEW_CAR, position: 'front', corner: '', variant: '', code: '', tint: '', features: [], cars: [], price: '', cost: '' },
  );
  const set = (changes) => setValues((v) => ({ ...v, ...changes }));
  const setCar = (i, changes) => set({ cars: values.cars.map((c, k) => (k === i ? { ...c, ...changes } : c)) });
  const bind = (name) => ({ value: values[name], onChange: (e) => set({ [name]: e.target.value }) });
  const { submit, busy, error } = useSubmit(async () => {
    const { code, position, corner, variant, tint, features, cars, price, cost } = values;
    const saved = await api(product ? `/products/${product.id}` : '/products', {
      method: product ? 'PUT' : 'POST',
      body: { code, ...toCar(values), position, corner, variant, tint, features, cars: cars.map(toCar), ...(isOwner && { price: toAmount(price), cost: toAmount(cost) }) },
    });
    notify({ title: product ? t('toast.saved') : t('toast.added'), text: carName(saved) });
    onDone(saved);
  });
  return (
    <Dialog icon={product ? Pencil : Plus} title={product ? t('product.edit') : t('product.add')} onClose={onClose}>
      <form onSubmit={submit}>
        <BrandPicker value={values.brand} onChange={(brand) => set({ brand })} />
        <Field icon={Car} label={t('product.model')}>
          <input required maxLength={80} {...bind('model')} />
        </Field>
        <div className="pair">
          <Years value={values} onChange={set} />
        </div>
        <fieldset className="positions">
          <legend>{t('inventory.type')}</legend>
          {Object.keys(POSITIONS).map((position) => (
            <label key={position}>
              <input type="radio" name="position" value={position} checked={values.position === position} onChange={() => set({ position })} />
              <GlassIcon position={position} />
              {t(`position.${position}`)}
            </label>
          ))}
        </fieldset>
        {NEEDS_CORNER.includes(values.position) && (
          <Field icon={MapPin} label={t('corner.label')}>
            <select required {...bind('corner')}>
              <option value="">{t('corner.choose')}</option>
              {Object.keys(CORNERS).map((c) => (
                <option key={c} value={c}>
                  {t(`corner.${c}`)}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field icon={Barcode} label={t('product.code')}>
          <input required maxLength={80} {...bind('code')} />
        </Field>
        {isOwner && (
          <div className="pair">
            <Field icon={Banknote} label={t('optional', { label: t('product.price') })}>
              <MoneyInput value={values.price} onChange={(price) => set({ price })} />
            </Field>
            <Field icon={Banknote} label={t('optional', { label: t('product.cost') })} hint={t('product.costHint')}>
              <MoneyInput value={values.cost} onChange={(cost) => set({ cost })} />
            </Field>
          </div>
        )}
        <Field icon={Palette} label={t('tint.label')}>
          <select {...bind('tint')}>
            <option value="">{t('tint.none')}</option>
            {Object.keys(TINTS).map((x) => (
              <option key={x} value={x}>
                {t(`tint.${x}`)}
              </option>
            ))}
          </select>
        </Field>
        <fieldset className="checks">
          <legend>
            <Settings2 /> {t('feature.label')}
          </legend>
          {Object.keys(FEATURES).map((f) => (
            <label key={f}>
              <input type="checkbox" checked={values.features.includes(f)} onChange={(e) => set({ features: e.target.checked ? [...values.features, f] : values.features.filter((x) => x !== f) })} />
              {t(`feature.${f}`)}
            </label>
          ))}
        </fieldset>
        <Field icon={Tags} label={t('product.variant')} hint={t('product.variantHint')}>
          <input maxLength={80} {...bind('variant')} />
        </Field>
        <fieldset className="cars">
          <legend>
            <Car /> {t('product.cars')}
          </legend>
          <small>{t('product.carsHint')}</small>
          {values.cars.map((car, i) => (
            <div className="pair" key={i}>
              <Field icon={Tag} label={t('product.brand')}>
                <input required list="brand-names" maxLength={80} value={car.brand} onChange={(e) => setCar(i, { brand: e.target.value })} />
              </Field>
              <Field icon={Car} label={t('product.model')}>
                <input required maxLength={80} value={car.model} onChange={(e) => setCar(i, { model: e.target.value })} />
              </Field>
              <Years value={car} onChange={(changes) => setCar(i, changes)} />
              <button type="button" onClick={() => set({ cars: values.cars.filter((_, k) => k !== i) })}>
                <Trash2 />
                {t('product.removeCar')}
              </button>
            </div>
          ))}
          <datalist id="brand-names">
            {BRANDS.map((b) => (
              <option key={b.key} value={b[language()]} />
            ))}
          </datalist>
          {values.cars.length < 20 && (
            <button type="button" onClick={() => set({ cars: [...values.cars, NEW_CAR] })}>
              <Plus />
              {t('product.addCar')}
            </button>
          )}
        </fieldset>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} icon={product ? undefined : Plus} label={product ? t('form.save') : t('product.add')} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
