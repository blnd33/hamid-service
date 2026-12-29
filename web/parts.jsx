import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { dateTime, t } from './i18n.js';

export const carName = (p) => `${p.brand} ${p.model} ${p.year}`;
const withVariant = (p, name) => name + (p.variant && t('comma') + p.variant);
export const windowName = (p) => withVariant(p, p.position === 'front' ? t('position.frontWindow') : t('position.rearWindow'));
export const pieces = (count) => t('pieces', { count });

/** The whole product in a few words, for links. */
export const ProductName = ({ product: p }) => (
  <>
    <bdi>{carName(p)}</bdi> {withVariant(p, p.position === 'front' ? t('position.frontShort') : t('position.rearShort'))}
  </>
);

/** Front glass has the mirror mount; rear glass has heating lines. */
export function GlassIcon({ position }) {
  return (
    <svg className={`glass glass-${position}`} viewBox="0 0 64 44" aria-hidden="true">
      <path d="M14 5Q32 1 50 5L61 37Q32 44 3 37Z" />
      {position === 'front' ? (
        <path className="detail" d="M28 4.5h8l-1.5 6h-5zM18 32L30 25M36 33L48 26" />
      ) : (
        <path className="detail" d="M14 13Q32 10 50 13M12 19.500Q32 16.500 52 19.500M10 26Q32 23.500 54 26M8 32.500Q32 31 56 32.500" />
      )}
    </svg>
  );
}

export function Availability({ total }) {
  return <span className={total ? 'available' : 'out'}>{total ? t('stock.available') : t('stock.out')}</span>;
}

export function Locations({ locations }) {
  if (!locations.length) return null;
  return (
    <ul className="tags" aria-label={t('stock.sections')}>
      {locations.map((l) => (
        <li key={l.sectionId}>
          <bdi>{l.section}</bdi> <b>{l.quantity}</b>
        </li>
      ))}
    </ul>
  );
}

/** One product as a line: what it is, where it is, how many. */
export function ProductLine({ product: p }) {
  return (
    <>
      <GlassIcon position={p.position} />
      <span className="line-name">
        <strong>
          <bdi>{carName(p)}</bdi>
        </strong>
        <span>{windowName(p)}</span>
        <span className="code">
          <bdi>{p.code}</bdi>
        </span>
      </span>
      <Locations locations={p.locations} />
      <span className="line-total">
        <b>{p.total}</b>
        <Availability total={p.total} />
      </span>
    </>
  );
}

const SENTENCE = {
  add: (m) => t('move.add', { to: m.toSection }),
  sell: (m) => t('move.sell', { from: m.fromSection }),
  transfer: (m) => t('move.transfer', { from: m.fromSection, to: m.toSection }),
  remove: (m) => t('move.remove', { from: m.fromSection }),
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

export function Movements({ items, showProduct = true }) {
  return (
    <ul className="movements">
      {items.map((m) => (
        <li key={m.id} className={`move-${m.action}`}>
          <div>
            <MoveSentence move={m} />
            {showProduct && (
              <Link to={`/products/${m.productId}`}>
                <ProductName product={m} />
              </Link>
            )}
            {m.note && <span className="note" dir="auto">{m.note}</span>}
          </div>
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

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** Whole numbers only. Also takes Arabic digits, which number inputs refuse on some phones. */
export function NumberInput({ value, onChange, min, max }) {
  const ref = useRef(null);
  useEffect(() => {
    const outside = value !== '' && (Number(value) < min || Number(value) > max);
    ref.current.setCustomValidity(outside ? t('form.between', { min: String(min), max: String(max) }) : '');
  }, [value, min, max]);
  const change = (e) => {
    const western = e.target.value
      .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660)
      .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x06f0);
    if (/^\d{0,6}$/.test(western)) onChange(western);
  };
  return <input ref={ref} type="text" inputMode="numeric" autoComplete="off" required value={value} onChange={change} />;
}

export const ErrorNote = ({ children }) => (children ? <p className="error" role="alert">{children}</p> : null);

export function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);
  // Placed on the page itself so it never takes on the colours of the bar it was opened from.
  return createPortal(
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <h2>{title}</h2>
      {children}
    </dialog>,
    document.body,
  );
}

export function FormButtons({ busy, label, onCancel }) {
  return (
    <div className="buttons">
      <button className="primary" disabled={busy}>
        {label}
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel}>
          {t('form.cancel')}
        </button>
      )}
    </div>
  );
}
