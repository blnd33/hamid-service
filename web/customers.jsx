import { Banknote, Bookmark, Phone, Pencil, Search, ShoppingCart, StickyNote, UserPlus, UserRound, Wallet, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, newRequestId, useLoad, useSubmit } from './api.js';
import { ReturnDialog, StockDialog } from './forms.jsx';
import { dateTime, dayText, money, t } from './i18n.js';
import { BrandLogo, Dialog, Empty, ErrorNote, Field, FormButtons, GlassIcon, MoneyInput, Movements, ProductName, fromAmount, pieces, toAmount } from './parts.jsx';
import { notify } from './toasts.jsx';

export const Balance = ({ amount }) => (
  <span className={amount > 0 ? 'owes' : 'quiet'}>
    {amount > 0 ? t('customer.owes', { amount: money(amount) }) : amount < 0 ? t('customer.credit', { amount: money(-amount) }) : t('customer.clear')}
  </span>
);

export function Customers() {
  const [q, setQ] = useState('');
  const [owing, setOwing] = useState(false);
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();
  const { data, error } = useLoad(`/customers?q=${encodeURIComponent(q)}${owing ? '&owing=1' : ''}`);
  return (
    <>
      <header className="heading">
        <h1>
          <UserRound />
          {t('nav.customers')}
        </h1>
        <button className="primary" onClick={() => setAdding(true)}>
          <UserPlus />
          {t('customer.add')}
        </button>
      </header>
      {data?.owed > 0 && (
        <p className="sum owed">
          <Wallet />
          {t('customer.allOwed')} <b>{money(data.owed)}</b>
        </p>
      )}
      <div className="filters">
        <Field icon={Search} label={t('customer.find')}>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        </Field>
        <label className="check">
          <input type="checkbox" checked={owing} onChange={(e) => setOwing(e.target.checked)} />
          {t('customer.owing')}
        </label>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <ul className="people">
        {data?.items.map((c) => (
          <li key={c.id}>
            <UserRound />
            <span>
              <Link to={`/customers/${c.id}`}>
                <bdi>{c.name}</bdi>
              </Link>{' '}
              <bdi className="quiet">{c.phone}</bdi>
            </span>
            <Balance amount={c.balance} />
          </li>
        ))}
      </ul>
      {data?.items.length === 0 && <Empty icon={UserRound}>{t('customer.none')}</Empty>}
      {adding && <CustomerDialog onClose={() => setAdding(false)} onDone={(c) => navigate(`/customers/${c.id}`)} />}
    </>
  );
}

export function Customer() {
  const { id } = useParams();
  const { data: c, error, isCurrent, reload } = useLoad(`/customers/${id}`);
  const [dialog, setDialog] = useState(null);
  if (!c || !isCurrent) return <ErrorNote>{error}</ErrorNote>;
  const close = () => setDialog(null);
  const done = () => {
    close();
    reload();
  };
  return (
    <>
      <header className="heading">
        <div>
          <h1>
            <UserRound />
            <bdi>{c.name}</bdi>
          </h1>
          <p>
            {c.phone && (
              <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}>
                <Phone /> <bdi>{c.phone}</bdi>
              </a>
            )}{' '}
            {c.note && <span dir="auto">{c.note}</span>}
          </p>
        </div>
        <button onClick={() => setDialog('edit')}>
          <Pencil />
          {t('product.editButton')}
        </button>
      </header>
      <ErrorNote>{error}</ErrorNote>
      <div className="sum owed">
        <Wallet />
        <Balance amount={c.balance} />
        {c.balance > 0 && (
          <button className="primary" onClick={() => setDialog('pay')}>
            <Banknote />
            {t('customer.pay')}
          </button>
        )}
      </div>
      {c.reservations.length > 0 && (
        <section>
          <h2>
            <Bookmark />
            {t('nav.reservations')}
          </h2>
          <ReservationList items={c.reservations} onChange={reload} showCustomer={false} />
        </section>
      )}
      <div className="columns">
        <section>
          <h2>
            <ShoppingCart />
            {t('customer.bought')}
          </h2>
          {c.movements.length ? <Movements items={c.movements} showCustomer={false} onReturn={(sale) => setDialog({ sale })} /> : <Empty icon={ShoppingCart}>{t('customer.nothing')}</Empty>}
        </section>
        <section>
          <h2>
            <Banknote />
            {t('customer.payments')}
          </h2>
          {c.payments.length ? (
            <ul className="movements">
              {c.payments.map((p) => (
                <li key={p.id}>
                  <div>
                    <b>{p.amount > 0 ? t('customer.paid', { amount: money(p.amount) }) : t('customer.refunded', { amount: money(-p.amount) })}</b>
                    {p.note && <span className="note" dir="auto">{p.note}</span>}
                  </div>
                  <span className="quiet">
                    <bdi>{p.employee}</bdi>
                    {t('comma')}
                    {dateTime(p.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={Banknote}>{t('customer.noPayments')}</Empty>
          )}
        </section>
      </div>
      {dialog === 'edit' && <CustomerDialog customer={c} onClose={close} onDone={done} />}
      {dialog === 'pay' && <PaymentDialog customer={c} onClose={close} onDone={done} />}
      {dialog?.sale && <ReturnDialog sale={dialog.sale} onClose={close} onDone={done} />}
    </>
  );
}

function CustomerDialog({ customer, onClose, onDone }) {
  const [values, setValues] = useState(customer ?? { name: '', phone: '', note: '' });
  const bind = (name) => ({ value: values[name], onChange: (e) => setValues({ ...values, [name]: e.target.value }) });
  const { submit, busy, error } = useSubmit(async () => {
    const { name, phone, note } = values;
    const saved = await api(customer ? `/customers/${customer.id}` : '/customers', { method: customer ? 'PUT' : 'POST', body: { name, phone, note } });
    notify({ title: customer ? t('toast.saved') : t('toast.customerAdded'), text: saved.name });
    onDone(saved);
  });
  return (
    <Dialog icon={customer ? Pencil : UserPlus} title={customer ? t('customer.edit') : t('customer.add')} onClose={onClose}>
      <form onSubmit={submit}>
        <Field icon={UserRound} label={t('customer.name')}>
          <input required maxLength={80} autoComplete="off" {...bind('name')} />
        </Field>
        <Field icon={Phone} label={t('optional', { label: t('customer.phone') })}>
          <input type="tel" maxLength={40} autoComplete="off" {...bind('phone')} />
        </Field>
        <Field icon={StickyNote} label={t('action.note')}>
          <input maxLength={200} {...bind('note')} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} label={customer ? t('form.save') : t('customer.add')} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function PaymentDialog({ customer, onClose, onDone }) {
  const [amount, setAmount] = useState(fromAmount(customer.balance));
  const [note, setNote] = useState('');
  const [requestId] = useState(newRequestId);
  const { submit, busy, error } = useSubmit(async () => {
    await api(`/customers/${customer.id}/payments`, { method: 'POST', body: { amount: toAmount(amount), note, requestId } });
    notify({ icon: Banknote, title: t('toast.payment'), text: `${customer.name}: ${money(toAmount(amount))}` });
    onDone();
  });
  return (
    <Dialog icon={Banknote} title={t('customer.pay')} onClose={onClose}>
      <p>
        <Balance amount={customer.balance} />
      </p>
      <form onSubmit={submit}>
        <Field icon={Banknote} label={t('customer.amount')}>
          <MoneyInput required value={amount} onChange={setAmount} />
        </Field>
        <Field icon={StickyNote} label={t('action.note')}>
          <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} icon={Banknote} label={t('customer.pay')} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

// Reservations

export function ReservationList({ items, onChange, showProduct = true, showCustomer = true }) {
  const [selling, setSelling] = useState(null);
  const [problem, setProblem] = useState(null);
  const attempt = async (work) => {
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(e.message);
    }
  };
  const sell = (r) => attempt(async () => setSelling({ reservation: r, product: await api(`/products/${r.productId}`) }));
  const cancel = (r) =>
    attempt(async () => {
      await api(`/reservations/${r.id}`, { method: 'DELETE' });
      notify({ icon: Bookmark, title: t('toast.reserveCancelled'), text: r.customer });
      onChange();
    });
  return (
    <>
      <ErrorNote>{problem}</ErrorNote>
      <ul className="people">
        {items.map((r) => (
          <li key={r.id}>
            {showProduct ? (
              <span className="line-art">
                <BrandLogo brand={r.brand} />
                <GlassIcon position={r.position} />
              </span>
            ) : (
              <Bookmark />
            )}
            <span>
              {showProduct && (
                <Link to={`/products/${r.productId}`}>
                  <ProductName product={r} />
                </Link>
              )}{' '}
              <strong>{pieces(r.quantity)}</strong>
              <span className="note">
                {showCustomer && (
                  <>
                    <Link to={`/customers/${r.customerId}`}>
                      <bdi>{r.customer}</bdi>
                    </Link>{' '}
                    <bdi>{r.phone}</bdi>{' '}
                  </>
                )}
                {r.until && <span className={r.expired ? 'out' : undefined}>{r.expired ? t('reserve.expired') : t('reserve.untilDate', { date: dayText(r.until) })}</span>}{' '}
                {r.note && <span dir="auto">{r.note}</span>}
              </span>
            </span>
            <button onClick={() => sell(r)}>
              <ShoppingCart />
              {t('reserve.sell')}
            </button>
            <button onClick={() => cancel(r)}>
              <X />
              {t('reserve.cancel')}
            </button>
          </li>
        ))}
      </ul>
      {selling && (
        <StockDialog
          product={selling.product}
          action="sell"
          reservation={selling.reservation}
          onClose={() => setSelling(null)}
          onDone={() => {
            setSelling(null);
            onChange();
          }}
        />
      )}
    </>
  );
}

export function Reservations() {
  const { data, error, reload } = useLoad('/reservations');
  return (
    <>
      <h1>
        <Bookmark />
        {t('nav.reservations')}
      </h1>
      <ErrorNote>{error}</ErrorNote>
      {data?.length === 0 ? <Empty icon={Bookmark}>{t('reserve.none')}</Empty> : data && <ReservationList items={data} onChange={reload} />}
    </>
  );
}
