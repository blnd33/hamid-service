import { createContext, useContext, useEffect, useRef } from 'react';
import { ArrowLeftRight, Bookmark, Check, CircleAlert, CircleCheck, CircleX, PackageMinus, PackagePlus, ShoppingCart, TriangleAlert, Truck, Undo2, Warehouse, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { findBrand } from './brand-store.js';
import { dateTime, money, t } from './i18n.js';

export const ACTION_ICON = { add: PackagePlus, sell: ShoppingCart, transfer: ArrowLeftRight, remove: PackageMinus, return: Undo2 };

/** The signed-in person. */
export const Me = createContext(null);
export const useIsOwner = () => useContext(Me)?.role === 'owner';
const LEVEL = {
  available: { icon: CircleCheck, text: () => t('stock.available') },
  low: { icon: TriangleAlert, text: () => t('stock.low') },
  out: { icon: CircleX, text: () => t('stock.out') },
  reserved: { icon: Bookmark, text: () => t('stock.reserved') },
};

/** The brand's logo, or its first letters when there is none. */
export function BrandLogo({ brand }) {
  const logo = findBrand(brand)?.logo;
  return (
    <span className="logo" aria-hidden="true">
      {logo ? <img src={logo} alt="" loading="lazy" /> : <span>{brand.slice(0, 2)}</span>}
    </span>
  );
}

/** A white picture on a coloured square, for figures and menus. */
export const IconTile = ({ icon: Icon, color }) => (
  <span className={`tile ${color}`} aria-hidden="true">
    <Icon />
  </span>
);

export const Empty = ({ icon: Icon, children }) => (
  <div className="empty">
    <Icon />
    <p>{children}</p>
  </div>
);

export const carName = (p) => `${p.brand} ${p.model} ${p.year}${p.yearTo > p.year ? `–${p.yearTo}` : ''}`;
const glassName = (p, form) => [t(`position.${p.position}${form}`), p.corner && t(`corner.${p.corner}`)].filter(Boolean).join(' ') + (p.variant && t('comma') + p.variant);
export const windowName = (p) => glassName(p, 'Window');
/** Tint and built-in parts, in words. */
export const detailNames = (p) => [p.tint && `${t('tint.label')}: ${t(`tint.${p.tint}`)}`, ...p.features.map((f) => t(`feature.${f}`))].filter(Boolean);
export const pieces = (count) => t('pieces', { count });

/** The whole product in a few words, for links. */
export const ProductName = ({ product: p }) => (
  <>
    <bdi>{carName(p)}</bdi> {glassName(p, 'Short')}
  </>
);

// Front glass has the mirror mount, rear glass has heating lines, and the rest have their own outline.
const GLASS = {
  front: ['M14 5Q32 1 50 5L61 37Q32 44 3 37Z', 'M28 4.5h8l-1.5 6h-5zM18 32L30 25M36 33L48 26'],
  rear: ['M14 5Q32 1 50 5L61 37Q32 44 3 37Z', 'M14 13Q32 10 50 13M12 19.500Q32 16.500 52 19.500M10 26Q32 23.500 54 26M8 32.500Q32 31 56 32.500'],
  door: ['M5 38L22 8Q24 4 29 4H57Q59 4 59 7V38Z', 'M24 30L36 16M33 32L45 18'],
  quarter: ['M13 38Q24 14 48 5Q51 4 51 8V38Z', 'M30 31L40 19'],
  sunroof: ['M12 5H52Q57 5 57 10V34Q57 39 52 39H12Q7 39 7 34V10Q7 5 12 5Z', 'M32 5V39M15 30L24 18M40 30L49 18'],
};
export function GlassIcon({ position }) {
  const [outline, detail] = GLASS[position];
  return (
    <svg className={`glass glass-${position}`} viewBox="0 0 64 44" aria-hidden="true">
      <path d={outline} />
      <path className="detail" d={detail} />
    </svg>
  );
}

export function Availability({ level }) {
  const { icon: Icon, text } = LEVEL[level];
  return (
    <span className={`level ${level}`}>
      <Icon />
      {text()}
    </span>
  );
}

export function Locations({ product: { locations, reserved, onOrder } }) {
  if (!locations.length && !onOrder) return null;
  return (
    <ul className="tags" aria-label={t('stock.sections')}>
      {locations.map((l) => (
        <li key={l.sectionId}>
          <Warehouse />
          <bdi>{l.section}</bdi> <b>{l.quantity}</b>
        </li>
      ))}
      {reserved > 0 && (
        <li className="held">
          <Bookmark />
          {t('stock.reservedCount', { count: reserved })}
        </li>
      )}
      {onOrder > 0 && (
        <li className="coming">
          <Truck />
          {t('stock.onOrder', { count: onOrder })}
        </li>
      )}
    </ul>
  );
}

/** One product as a line: what it is, where it is, how many. */
export function ProductLine({ product: p }) {
  return (
    <>
      <span className="line-art">
        <BrandLogo brand={p.brand} />
        <GlassIcon position={p.position} />
      </span>
      <span className="line-name">
        <strong>
          <bdi>{carName(p)}</bdi>
        </strong>
        <span>{windowName(p)}</span>
        <span className="code">
          <bdi>{p.code}</bdi>
        </span>
      </span>
      <Locations product={p} />
      <span className="line-total">
        <b>{p.total}</b>
        <Availability level={p.level} />
        {p.price !== null && <span className="price">{money(p.price)}</span>}
      </span>
    </>
  );
}

const SENTENCE = {
  add: (m) => t('move.add', { to: m.toSection }),
  sell: (m) => t('move.sell', { from: m.fromSection }),
  transfer: (m) => t('move.transfer', { from: m.fromSection, to: m.toSection }),
  remove: (m) => t('move.remove', { from: m.fromSection }),
  return: (m) => t('move.return', { to: m.toSection }),
};

/** The sentence keeps its {n} so the quantity can be bold wherever the language puts it. */
function MoveSentence({ move }) {
  const sentence = SENTENCE[move.action](move);
  const at = sentence.indexOf('{n}');
  return (
    <>
      {sentence.slice(0, at)}
      <b>{move.quantity}</b>
      {sentence.slice(at + 3)}
    </>
  );
}

function ActionBadge({ action }) {
  const Icon = ACTION_ICON[action];
  return (
    <span className={`badge move-${action}`}>
      <Icon />
    </span>
  );
}

/** `onReturn` adds a return button to every sale that still has pieces to give back. */
export function Movements({ items, showProduct = true, showCustomer = true, onReturn }) {
  return (
    <ul className="movements">
      {items.map((m) => (
        <li key={m.id}>
          <ActionBadge action={m.action} />
          <div>
            <MoveSentence move={m} />
            {showProduct && (
              <Link to={`/products/${m.productId}`}>
                <ProductName product={m} />
              </Link>
            )}
            {(m.unitPrice !== null || (showCustomer && m.customer)) && (
              <span className="note">
                {m.unitPrice !== null && <b>{money(m.unitPrice * m.quantity)}</b>}{' '}
                {showCustomer && m.customer && <Link to={`/customers/${m.customerId}`}>{t(m.action === 'return' ? 'sale.from' : 'sale.to', { name: m.customer })}</Link>}
              </span>
            )}
            {m.returned > 0 && <span className="note">{t('return.done', { count: m.returned })}</span>}
            {m.note && <span className="note"><bdi>{m.note}</bdi></span>}
          </div>
          {onReturn && m.action === 'sell' && m.returned < m.quantity && (
            <button className="give-back" onClick={() => onReturn(m)}>
              <Undo2 />
              {t('return.button')}
            </button>
          )}
          <span className="quiet">
            <bdi>{m.employee}</bdi>
            {t('comma')}
            <time dateTime={m.createdAt}>{dateTime(m.createdAt)}</time>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Field({ label, icon: Icon, hint, children }) {
  return (
    <label className="field">
      <span>
        {Icon && <Icon />}
        {label}
      </span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

const western = (text) => text.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x06f0);

/** Whole numbers only. Also takes Arabic digits, which number inputs refuse on some phones. */
export function NumberInput({ value, onChange, min, max, required = true }) {
  const ref = useRef(null);
  useEffect(() => {
    const outside = value !== '' && (Number(value) < min || Number(value) > max);
    ref.current.setCustomValidity(outside ? t('form.between', { min: String(min), max: String(max) }) : '');
  }, [value, min, max]);
  const change = (e) => {
    const typed = western(e.target.value);
    if (/^\d{0,6}$/.test(typed)) onChange(typed);
  };
  return <input ref={ref} type="text" inputMode="numeric" autoComplete="off" required={required} value={value} onChange={change} />;
}

/** Between what is typed (12.50) and what is kept (1250). Empty means not known. */
export const toAmount = (typed) => (typed === '' ? null : Math.round(Number(typed) * 100));
export const fromAmount = (amount) => (amount === null || amount === undefined ? '' : String(amount / 100));

export function MoneyInput({ value, onChange, required = false }) {
  const change = (e) => {
    const typed = western(e.target.value).replace(/[,،٬\s]/g, '').replace('٫', '.');
    if (/^\d{0,11}(\.\d{0,2})?$/.test(typed) && typed !== '.') onChange(typed);
  };
  // Shown with thousands separated, so a missing zero is easy to spot.
  const [whole, ...decimals] = value.split('.');
  const shown = [whole.replace(/\B(?=(\d{3})+$)/g, ','), ...decimals].join('.');
  return <input type="text" inputMode="decimal" autoComplete="off" dir="ltr" className="money" required={required} title={t('form.money')} value={shown} onChange={change} />;
}

export const ErrorNote = ({ children }) => (children ? (
    <p className="error" role="alert">
      <CircleAlert />
      <span>{children}</span>
    </p>
  ) : null);

export function Dialog({ title, icon: Icon, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);
  // Closing a dialog that was opened from this one reaches here too, and must not close both.
  // Placed on the page itself so it never takes on the colours of the bar it was opened from.
  return createPortal(
    <dialog ref={ref} onClose={(e) => e.target === e.currentTarget && onClose()} aria-label={title}>
      <h2>
        {Icon && <Icon />}
        {title}
      </h2>
      {children}
    </dialog>,
    document.body,
  );
}

export function FormButtons({ busy, label, icon: Icon = Check, onCancel }) {
  return (
    <div className="buttons">
      <button className="primary" disabled={busy}>
        <Icon />
        {label}
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel}>
          <X />
          {t('form.cancel')}
        </button>
      )}
    </div>
  );
}
