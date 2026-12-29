import { Banknote, Calendar, CircleCheck, ClipboardList, Hash, PackagePlus, Pencil, Phone, Plus, Search, StickyNote, Trash2, Truck, UserRound, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, newRequestId, useLoad, useSubmit } from './api.js';
import { SectionSelect } from './forms.jsx';
import { dateTime, dayText, money, t } from './i18n.js';
import { BrandLogo, Dialog, Empty, ErrorNote, Field, FormButtons, GlassIcon, MoneyInput, NumberInput, ProductName, carName, fromAmount, toAmount, useIsOwner } from './parts.jsx';
import { notify } from './toasts.jsx';

export function Orders() {
  const isOwner = useIsOwner();
  const orders = useLoad('/orders');
  const reorder = useLoad('/reorder');
  const suppliers = useLoad('/suppliers');
  const [chosen, setChosen] = useState([]);
  const [dialog, setDialog] = useState(null);
  const [problem, setProblem] = useState(null);
  const close = () => setDialog(null);
  const done = () => {
    close();
    setChosen([]);
    orders.reload();
    reorder.reload();
    suppliers.reload();
  };
  const cancel = async (order) => {
    setProblem(null);
    try {
      await api(`/orders/${order.id}`, { method: 'DELETE' });
      notify({ icon: X, title: t('toast.orderCancelled'), text: order.supplier });
      done();
    } catch (e) {
      setProblem(e.message);
    }
  };
  const picked = (reorder.data ?? []).filter((p) => chosen.includes(p.id));
  return (
    <>
      <header className="heading">
        <h1>
          <Truck />
          {t('nav.orders')}
        </h1>
        {isOwner && (
          <button className={picked.length ? undefined : 'primary'} onClick={() => setDialog({ order: picked })}>
            <Plus />
            {t('orders.create')}
          </button>
        )}
      </header>
      <ErrorNote>{problem ?? orders.error}</ErrorNote>
      <section>
        <h2>
          <ClipboardList />
          {t('orders.reorder')}
        </h2>
        {reorder.data?.length === 0 && <Empty icon={CircleCheck}>{t('orders.reorderNone')}</Empty>}
        {reorder.data?.length > 0 && (
          <>
            <p className="quiet">{t('orders.reorderHint')}</p>
            <ul className="people scroll">
              {reorder.data.map((p) => (
                <li key={p.id}>
                  {isOwner && (
                    <input
                      type="checkbox"
                      aria-label={carName(p)}
                      checked={chosen.includes(p.id)}
                      onChange={(e) => setChosen(e.target.checked ? [...chosen, p.id] : chosen.filter((x) => x !== p.id))}
                    />
                  )}
                  <span className="line-art">
                    <BrandLogo brand={p.brand} />
                    <GlassIcon position={p.position} />
                  </span>
                  <span>
                    <Link to={`/products/${p.id}`}>
                      <ProductName product={p} />
                    </Link>
                    <span className="note">
                      {t('orders.left', { count: p.total })}
                      {t('comma')}
                      {t('orders.sold', { count: p.sold })}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            {picked.length > 0 && (
              <button className="primary" onClick={() => setDialog({ order: picked })}>
                <Truck />
                {t('orders.createCount', { count: picked.length })}
              </button>
            )}
          </>
        )}
      </section>
      <section>
        <h2>
          <Truck />
          {t('orders.list')}
        </h2>
        {orders.data?.length === 0 && <Empty icon={Truck}>{t('orders.none')}</Empty>}
        <ul className="orders">
          {orders.data?.map((o) => (
            <li key={o.id}>
              <header>
                <strong>{t('orders.from', { name: o.supplier })}</strong>
                <span className={`status ${o.status}`}>{t(`orders.status.${o.status}`)}</span>
                <span className="quiet">
                  {dateTime(o.createdAt)}
                  {o.expected && t('comma') + t('orders.expectedDate', { date: dayText(o.expected) })}
                </span>
                {isOwner && (o.status === 'open' || o.status === 'part') && (
                  <button onClick={() => cancel(o)}>
                    <X />
                    {t('orders.cancel')}
                  </button>
                )}
              </header>
              {o.note && <p dir="auto">{o.note}</p>}
              <ul className="people">
                {o.items.map((i) => (
                  <li key={i.id}>
                    <GlassIcon position={i.position} />
                    <span>
                      <Link to={`/products/${i.productId}`}>
                        <ProductName product={i} />
                      </Link>
                      <span className="note">
                        {t('orders.arrived', { received: i.received, quantity: i.quantity })}
                        {isOwner && i.unitCost !== null && t('comma') + t('orders.unitCost') + ': ' + money(i.unitCost)}
                      </span>
                    </span>
                    {(o.status === 'open' || o.status === 'part') && i.received < i.quantity && (
                      <button onClick={() => setDialog({ receive: i, orderId: o.id })}>
                        <PackagePlus />
                        {t('orders.receive')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <header className="heading">
          <h2>
            <UserRound />
            {t('supplier.title')}
          </h2>
          {isOwner && (
            <button onClick={() => setDialog({ supplier: {} })}>
              <Plus />
              {t('supplier.add')}
            </button>
          )}
        </header>
        {suppliers.data?.length === 0 && <Empty icon={UserRound}>{t('supplier.none')}</Empty>}
        <ul className="people">
          {suppliers.data?.map((s) => (
            <li key={s.id}>
              <UserRound />
              <span>
                <strong>
                  <bdi>{s.name}</bdi>
                </strong>{' '}
                {s.phone && (
                  <a href={`tel:${s.phone.replace(/[^\d+]/g, '')}`}>
                    <bdi>{s.phone}</bdi>
                  </a>
                )}
                {s.note && <span className="note" dir="auto">{s.note}</span>}
              </span>
              {isOwner && (
                <button onClick={() => setDialog({ supplier: s })}>
                  <Pencil />
                  {t('product.editButton')}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
      {dialog?.supplier && <SupplierDialog supplier={dialog.supplier} onClose={close} onDone={done} />}
      {dialog?.receive && <ReceiveDialog item={dialog.receive} orderId={dialog.orderId} onClose={close} onDone={done} />}
      {dialog?.order && <OrderDialog products={dialog.order} suppliers={suppliers.data ?? []} onClose={close} onDone={done} />}
    </>
  );
}

function SupplierDialog({ supplier, onClose, onDone }) {
  const [values, setValues] = useState({ name: '', phone: '', note: '', ...supplier });
  const bind = (name) => ({ value: values[name], onChange: (e) => setValues({ ...values, [name]: e.target.value }) });
  const { submit, busy, error } = useSubmit(async () => {
    const { name, phone, note } = values;
    await api(supplier.id ? `/suppliers/${supplier.id}` : '/suppliers', { method: supplier.id ? 'PUT' : 'POST', body: { name, phone, note } });
    notify({ title: t('toast.supplier'), text: name });
    onDone();
  });
  const title = supplier.id ? t('supplier.edit') : t('supplier.add');
  return (
    <Dialog icon={UserRound} title={title} onClose={onClose}>
      <form onSubmit={submit}>
        <Field icon={UserRound} label={t('supplier.name')}>
          <input required maxLength={80} {...bind('name')} />
        </Field>
        <Field icon={Phone} label={t('optional', { label: t('customer.phone') })}>
          <input type="tel" maxLength={40} {...bind('phone')} />
        </Field>
        <Field icon={StickyNote} label={t('action.note')}>
          <input maxLength={200} {...bind('note')} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} label={supplier.id ? t('form.save') : t('supplier.add')} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

const toItem = (p) => ({ product: p, quantity: String(p.suggested ?? 1), cost: fromAmount(p.cost) });

function OrderDialog({ products, suppliers, onClose, onDone }) {
  const [supplier, setSupplier] = useState(suppliers.length === 1 ? String(suppliers[0].id) : suppliers.length ? '' : 'new');
  const [name, setName] = useState('');
  const [items, setItems] = useState(products.map(toItem));
  const [expected, setExpected] = useState('');
  const [note, setNote] = useState('');
  const [requestId] = useState(newRequestId);
  const change = (i, changes) => setItems(items.map((x, k) => (k === i ? { ...x, ...changes } : x)));
  const { submit, busy, error } = useSubmit(async () => {
    let supplierId = Number(supplier);
    if (supplier === 'new') {
      const made = await api('/suppliers', { method: 'POST', body: { name } });
      suppliers.push(made);
      setSupplier(String(made.id));
      supplierId = made.id;
    }
    await api('/orders', {
      method: 'POST',
      body: { supplierId, expected, note, requestId, items: items.map((i) => ({ productId: i.product.id, quantity: Number(i.quantity), unitCost: toAmount(i.cost) })) },
    });
    notify({ icon: Truck, title: t('toast.ordered') });
    onDone();
  });
  return (
    <Dialog icon={Truck} title={t('orders.create')} onClose={onClose}>
      <form onSubmit={submit}>
        <Field icon={UserRound} label={t('supplier.label')}>
          <select required value={supplier} onChange={(e) => setSupplier(e.target.value)}>
            <option value="">{t('supplier.choose')}</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value="new">{t('supplier.add')}</option>
          </select>
        </Field>
        {supplier === 'new' && (
          <Field icon={UserRound} label={t('supplier.name')}>
            <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        {items.map((item, i) => (
          <fieldset className="cars" key={item.product.id}>
            <legend>
              <ProductName product={item.product} />
            </legend>
            <div className="pair">
              <Field icon={Hash} label={t('product.quantity')}>
                <NumberInput min={1} max={100000} value={item.quantity} onChange={(quantity) => change(i, { quantity })} />
              </Field>
              <Field icon={Banknote} label={t('optional', { label: t('orders.unitCost') })}>
                <MoneyInput value={item.cost} onChange={(cost) => change(i, { cost })} />
              </Field>
              <button type="button" onClick={() => setItems(items.filter((_, k) => k !== i))}>
                <Trash2 />
                {t('orders.removeItem')}
              </button>
            </div>
          </fieldset>
        ))}
        <ProductPicker label={t('orders.addItem')} skip={items.map((i) => i.product.id)} onPick={(p) => setItems([...items, toItem(p)])} />
        <Field icon={Calendar} label={t('orders.expected')}>
          <input type="date" value={expected} onChange={(e) => setExpected(e.target.value)} />
        </Field>
        <Field icon={StickyNote} label={t('action.note')}>
          <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} icon={Truck} label={t('orders.create')} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function ProductPicker({ label, skip, onPick }) {
  const [q, setQ] = useState('');
  const { data } = useLoad(q.trim() ? `/products?limit=6&q=${encodeURIComponent(q)}` : null);
  return (
    <>
      <Field icon={Search} label={label}>
        {/* Enter would otherwise send the order before a window is chosen. */}
        <input type="search" placeholder={t('search.placeholder')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} />
      </Field>
      {q.trim() && data && (
        <ul className="choices">
          {data.items
            .filter((p) => !skip.includes(p.id))
            .map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    setQ('');
                    onPick(p);
                  }}
                >
                  <Plus />
                  <span>
                    <ProductName product={p} />
                  </span>
                  <span className="quiet">{t('orders.left', { count: p.total })}</span>
                </button>
              </li>
            ))}
        </ul>
      )}
    </>
  );
}

function ReceiveDialog({ item, orderId, onClose, onDone }) {
  const left = item.quantity - item.received;
  const [quantity, setQuantity] = useState(String(left));
  const [to, setTo] = useState('');
  const [requestId] = useState(newRequestId);
  const { submit, busy, error } = useSubmit(async () => {
    await api(`/orders/${orderId}/receive`, { method: 'POST', body: { itemId: item.id, quantity: Number(quantity), toSectionId: Number(to), requestId } });
    notify({ icon: PackagePlus, title: t('toast.received'), text: carName(item) });
    onDone();
  });
  return (
    <Dialog icon={PackagePlus} title={t('orders.receiveTitle')} onClose={onClose}>
      <p>
        <ProductName product={item} />
      </p>
      <form onSubmit={submit}>
        <Field icon={Hash} label={t('product.quantity')}>
          <NumberInput min={1} max={left} value={quantity} onChange={setQuantity} />
        </Field>
        <SectionSelect value={to} onChange={setTo} />
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} icon={PackagePlus} label={t('orders.receive')} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
