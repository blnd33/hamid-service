import { CircleCheck, TriangleAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { t } from './i18n.js';

const SHOWN_MS = 6000;
let items = [];
let nextId = 0;
let show = () => {};
const change = (next) => {
  items = next;
  show(items);
};
const dismiss = (id) => change(items.filter((item) => item.id !== id));

/** Confirms something that just happened, with an optional warning such as low stock. */
export function notify({ title, text, warning, icon = CircleCheck }) {
  const id = nextId++;
  change([...items.slice(-2), { id, title, text, warning, icon }]);
  setTimeout(() => dismiss(id), warning ? SHOWN_MS * 1.5 : SHOWN_MS);
}

export function Toasts() {
  const [shown, setShown] = useState(items);
  useEffect(() => {
    show = setShown;
    return () => {
      show = () => {};
    };
  }, []);
  return (
    <div className="toasts" role="status">
      {shown.map(({ id, title, text, warning, icon: Icon }) => (
        <div key={id} className={warning ? 'toast has-warning' : 'toast'}>
          <Icon />
          <div>
            <strong>{title}</strong>
            {text && <span dir="auto">{text}</span>}
            {warning && (
              <span className="warning">
                <TriangleAlert />
                {warning}
              </span>
            )}
          </div>
          <button aria-label={t('toast.close')} onClick={() => dismiss(id)}>
            <X />
          </button>
        </div>
      ))}
    </div>
  );
}
