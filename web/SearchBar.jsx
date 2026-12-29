import { Search, SearchX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useLoad } from './api.js';
import { t } from './i18n.js';
import { Empty, ErrorNote, ProductLine } from './parts.jsx';

/** The search on every page. Answers while typing; arrow keys and Enter open a result. */
export function SearchBar() {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef(null);
  const input = useRef(null);
  const navigate = useNavigate();
  const { key } = useLocation();
  const { data, error, isCurrent, reload } = useLoad(query ? `/products?limit=8&q=${encodeURIComponent(query)}` : null);
  const upToDate = isCurrent && query === text.trim();
  const items = query && data ? data.items : [];

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 80);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => setActive(-1), [query]);
  useEffect(() => setOpen(false), [key]);
  useEffect(() => {
    const outside = (e) => !box.current.contains(e.target) && setOpen(false);
    const shortcut = (e) => {
      if (e.key !== '/' || e.target.closest('input, textarea, select, dialog')) return;
      e.preventDefault();
      input.current.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', shortcut);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', shortcut);
    };
  }, []);

  const go = (path) => {
    setOpen(false);
    input.current.blur();
    navigate(path);
  };
  const showAll = () => go(`/inventory?q=${encodeURIComponent(text.trim())}`);
  const onKeyDown = (e) => {
    if (e.key === 'Escape') setOpen(false);
    if (!items.length || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    setOpen(true);
    setActive((a) => (e.key === 'ArrowDown' ? (a + 1) % items.length : a <= 0 ? items.length - 1 : a - 1));
  };
  const onSubmit = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    // Results on screen may still belong to the previous words; never open one of those.
    if (upToDate && items[active]) return go(`/products/${items[active].id}`);
    if (upToDate && items.length === 1) return go(`/products/${items[0].id}`);
    showAll();
  };

  const showing = open && Boolean(query);
  return (
    <form className="search" role="search" ref={box} onSubmit={onSubmit}>
      <Search className="search-icon" />
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label={t('search.label')}
        aria-expanded={showing}
        aria-controls="search-results"
        aria-autocomplete="list"
        aria-activedescendant={showing && items[active] ? `result-${items[active].id}` : undefined}
        placeholder={t('search.placeholder')}
        dir="auto"
        autoComplete="off"
        maxLength={200}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          setOpen(true);
          reload(); // Counts may have changed since the last look.
        }}
        onKeyDown={onKeyDown}
      />
      {showing && (
        <div className="results">
          <ErrorNote>{error}</ErrorNote>
          <ul id="search-results" role="listbox" aria-label={t('search.results')}>
            {items.map((p, i) => (
              <li key={p.id} id={`result-${p.id}`} role="option" aria-selected={i === active} className="line" onClick={() => go(`/products/${p.id}`)}>
                <ProductLine product={p} />
              </li>
            ))}
          </ul>
          {upToDate && !error && data.total === 0 && <Empty icon={SearchX}>{t('search.none', { query })}</Empty>}
          {data && data.total > items.length && (
            <button type="button" className="all" onClick={showAll}>
              {t('search.all', { count: data.total })}
            </button>
          )}
        </div>
      )}
    </form>
  );
}
