import { useEffect, useRef } from 'react';
import { Link } from 'react-router';

export const windowName = (p) => (p.position === 'front' ? 'Front' : 'Rear');
export const carName = (p) => `${p.brand} ${p.model}`;
export const pieces = (n) => `${n.toLocaleString()} ${n === 1 ? 'piece' : 'pieces'}`;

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
  return <span className={total ? 'available' : 'out'}>{total ? 'Available' : 'Out of stock'}</span>;
}

export function Locations({ locations }) {
  if (!locations.length) return null;
  return (
    <ul className="tags" aria-label="Storage sections">
      {locations.map((l) => (
        <li key={l.sectionId}>
          {l.section} <b>{l.quantity}</b>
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
          {carName(p)} {p.year}
        </strong>
        <span>
          {windowName(p)} window{p.variant && `, ${p.variant}`}
        </span>
        <span className="code">{p.code}</span>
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
  add: (m) => `added to ${m.toSection}`,
  sell: (m) => `sold from ${m.fromSection}`,
  transfer: (m) => `moved from ${m.fromSection} to ${m.toSection}`,
  remove: (m) => `removed from ${m.fromSection}`,
};
const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function Movements({ items, showProduct = true }) {
  return (
    <ul className="movements">
      {items.map((m) => (
        <li key={m.id} className={`move-${m.action}`}>
          <div>
            <b>{m.quantity}</b> {SENTENCE[m.action](m)}
            {showProduct && (
              <Link to={`/products/${m.productId}`}>
                {carName(m)} {m.year} {windowName(m).toLowerCase()}
                {m.variant && `, ${m.variant}`}
              </Link>
            )}
            {m.note && <q>{m.note}</q>}
          </div>
          <span className="quiet">
            {m.employee}, <time dateTime={m.createdAt}>{when.format(new Date(m.createdAt))}</time>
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

export const ErrorNote = ({ children }) => (children ? <p className="error" role="alert">{children}</p> : null);

export function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <h2>{title}</h2>
      {children}
    </dialog>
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
          Cancel
        </button>
      )}
    </div>
  );
}
