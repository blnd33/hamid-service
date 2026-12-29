import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, useLoad, useSubmit } from './api.js';
import { ProductDialog, StockDialog } from './forms.jsx';
import { t } from './i18n.js';
import { Availability, Dialog, ErrorNote, Field, FormButtons, GlassIcon, Movements, ProductLine, ProductName, carName, pieces, windowName } from './parts.jsx';

export function Dashboard() {
  const { data: s, error } = useLoad('/summary');
  const { data: sections } = useLoad('/sections');
  const { data: moves } = useLoad('/movements?limit=8');
  if (!s) return <ErrorNote>{error}</ErrorNote>;
  return (
    <>
      <h1>
        {t('home.title', { pieces: pieces(s.pieces), windows: t('windows', { count: s.products }) })}
      </h1>
      <p className="quiet">{s.soldToday ? t('home.sold', { pieces: pieces(s.soldToday) }) : t('home.soldNone')}</p>
      {sections && <Racks sections={sections} />}
      <div className="columns">
        <section>
          <h2>{t('home.latest')}</h2>
          {moves?.length ? <Movements items={moves} /> : <p className="empty">{t('move.none')}</p>}
        </section>
        <section>
          <h2>{s.outOfStock.total ? t('home.outCount', { count: s.outOfStock.total }) : t('stock.out')}</h2>
          {s.outOfStock.total ? (
            <ul className="plain">
              {s.outOfStock.items.map((p) => (
                <li key={p.id}>
                  <Link to={`/products/${p.id}`}>
                    <ProductName product={p} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">{t('home.allIn')}</p>
          )}
        </section>
      </div>
    </>
  );
}

/** Sections drawn as racks; each bar is a share of the fullest section. */
function Racks({ sections, onRename }) {
  const most = Math.max(1, ...sections.map((s) => s.pieces));
  if (!sections.length)
    return (
      <p className="empty">
        <Link to="/sections">{t('sections.none')}</Link>
      </p>
    );
  return (
    <ul className="racks">
      {sections.map((s) => (
        <li key={s.id}>
          <Link to={`/inventory?section=${s.id}`}>
            <bdi>{s.name}</bdi>
          </Link>
          <span className="rack" aria-hidden="true">
            <span style={{ width: `${(s.pieces / most) * 100}%` }} />
          </span>
          <span className="rack-count">{pieces(s.pieces)}</span>
          {onRename && <button onClick={() => onRename(s)}>{t('section.rename')}</button>}
        </li>
      ))}
    </ul>
  );
}

const PAGE = 25;

export function Inventory() {
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();
  const { data: sections } = useLoad('/sections');
  const q = params.get('q') ?? '';
  const section = params.get('section') ?? '';
  const page = Math.max(0, Number.parseInt(params.get('page'), 10) || 0);
  const query = new URLSearchParams({ q, limit: PAGE, offset: page * PAGE, ...(section && { sectionId: section }) });
  const { data, error } = useLoad(`/products?${query}`);
  const change = (next) => {
    const all = { q, section, page: '', ...next };
    setParams(Object.fromEntries(Object.entries(all).filter(([, v]) => v)));
  };
  return (
    <>
      <header className="heading">
        <h1>{q ? t('inventory.matches', { query: q }) : t('inventory.title')}</h1>
        <button className="primary" onClick={() => setAdding(true)}>
          {t('product.add')}
        </button>
      </header>
      <div className="filters">
        <Field label={t('inventory.section')}>
          <select value={section} onChange={(e) => change({ section: e.target.value })}>
            <option value="">{t('inventory.allSections')}</option>
            {sections?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        {q && <button onClick={() => change({ q: '' })}>{t('inventory.clear')}</button>}
        {data && (
          <span className="quiet">{t('windows', { count: data.total })}</span>
        )}
      </div>
      <ErrorNote>{error}</ErrorNote>
      <ul className="lines">
        {data?.items.map((p) => (
          <li key={p.id}>
            <Link className="line" to={`/products/${p.id}`}>
              <ProductLine product={p} />
            </Link>
          </li>
        ))}
      </ul>
      {data?.total === 0 && <p className="empty">{q || section ? t('inventory.noneHere') : t('inventory.none')}</p>}
      {data?.total > PAGE && (
        <nav className="pager" aria-label={t('inventory.pages')}>
          <button disabled={!page} onClick={() => change({ page: String(page - 1 || '') })}>
            {t('inventory.previous')}
          </button>
          <span>
            {t('inventory.page', { page: page + 1, last: Math.ceil(data.total / PAGE) })}
          </span>
          <button disabled={(page + 1) * PAGE >= data.total} onClick={() => change({ page: String(page + 1) })}>
            {t('inventory.next')}
          </button>
        </nav>
      )}
      {adding && <ProductDialog onClose={() => setAdding(false)} onDone={(p) => navigate(`/products/${p.id}`)} />}
    </>
  );
}

export function Product() {
  const { id } = useParams();
  const { data: p, error, isCurrent, reload } = useLoad(`/products/${id}`);
  const { data: moves, reload: reloadMoves } = useLoad(`/movements?limit=20&productId=${id}`);
  const [dialog, setDialog] = useState(null);
  if (!p || !isCurrent) return <ErrorNote>{error}</ErrorNote>;
  const close = () => setDialog(null);
  const done = () => {
    close();
    reload();
    reloadMoves();
  };
  return (
    <>
      <header className="heading product">
        <GlassIcon position={p.position} />
        <div>
          <h1>
            <bdi>{carName(p)}</bdi>
          </h1>
          <p>
            {windowName(p)}{' '}
            <span className="code">
              <bdi>{p.code}</bdi>
            </span>
          </p>
        </div>
        <button onClick={() => setDialog({ edit: true })}>{t('product.editButton')}</button>
      </header>
      <ErrorNote>{error}</ErrorNote>
      <table className="stock">
        <caption>{t('product.stored')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('inventory.section')}</th>
            <th scope="col">{t('product.quantity')}</th>
            <th scope="col">
              <span className="hidden">{t('product.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {p.locations.map((l) => (
            <tr key={l.sectionId}>
              <th scope="row">
                <bdi>{l.section}</bdi>
              </th>
              <td>{l.quantity}</td>
              <td className="buttons">
                {[['sell', t('action.sell')], ['transfer', t('action.transfer')], ['remove', t('action.remove')]].map(([action, label]) => (
                  <button key={action} aria-label={t('action.from', { action: label, section: l.section })} onClick={() => setDialog({ action, from: l.sectionId })}>
                    {label}
                  </button>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t('product.total')}</th>
            <td>{p.total}</td>
            <td className="buttons">
              <Availability total={p.total} />
              <button className="primary" onClick={() => setDialog({ action: 'add' })}>
                {t('action.addTitle')}
              </button>
            </td>
          </tr>
        </tfoot>
      </table>
      <h2>{t('product.history')}</h2>
      {moves?.length ? <Movements items={moves} showProduct={false} /> : <p className="empty">{t('product.noHistory')}</p>}
      {dialog?.action && <StockDialog product={p} action={dialog.action} fromSectionId={dialog.from} onClose={close} onDone={done} />}
      {dialog?.edit && <ProductDialog product={p} onClose={close} onDone={done} />}
    </>
  );
}

export function History() {
  const [older, setOlder] = useState([]);
  const [ended, setEnded] = useState(false);
  const { data, error } = useLoad('/movements?limit=50');
  // The newest page can refresh on its own, so drop anything already shown.
  const items = data ? [...data, ...older.filter((m) => m.id < data.at(-1)?.id)] : [];
  const more = useSubmit(async () => {
    const next = await api(`/movements?limit=50&before=${items.at(-1).id}`);
    setOlder([...items, ...next]);
    setEnded(next.length < 50);
  });
  return (
    <>
      <h1>{t('product.history')}</h1>
      <ErrorNote>{error ?? more.error}</ErrorNote>
      {data?.length === 0 ? <p className="empty">{t('move.none')}</p> : <Movements items={items} />}
      {data?.length === 50 && !ended && (
        <button onClick={more.submit} disabled={more.busy}>
          {t('history.older')}
        </button>
      )}
    </>
  );
}

export function Sections({ isOwner }) {
  const { data, error, reload } = useLoad('/sections');
  const [editing, setEditing] = useState(null);
  return (
    <>
      <header className="heading">
        <h1>{t('nav.sections')}</h1>
        {isOwner && (
          <button className="primary" onClick={() => setEditing({ name: '' })}>
            {t('section.add')}
          </button>
        )}
      </header>
      <ErrorNote>{error}</ErrorNote>
      {data && <Racks sections={data} onRename={isOwner ? setEditing : null} />}
      {editing && (
        <SectionDialog
          section={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </>
  );
}

function SectionDialog({ section, onClose, onDone }) {
  const [name, setName] = useState(section.name);
  const { submit, busy, error } = useSubmit(async () => {
    await api(section.id ? `/sections/${section.id}` : '/sections', { method: section.id ? 'PUT' : 'POST', body: { name } });
    onDone();
  });
  return (
    <Dialog title={section.id ? t('section.renameTitle') : t('section.add')} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label={t('section.name')}>
          <input required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} label={section.id ? t('section.save') : t('section.add')} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

export function Employees({ me }) {
  const { data, error, reload } = useLoad('/employees');
  const [dialog, setDialog] = useState(null);
  const [switchError, setSwitchError] = useState(null);
  const setActive = async (e) => {
    setSwitchError(null);
    try {
      await api(`/employees/${e.id}`, { method: 'PUT', body: { active: !e.active } });
      reload();
    } catch (problem) {
      setSwitchError(problem.message);
    }
  };
  return (
    <>
      <header className="heading">
        <h1>{t('nav.employees')}</h1>
        <button className="primary" onClick={() => setDialog({})}>
          {t('employee.add')}
        </button>
      </header>
      <ErrorNote>{error ?? switchError}</ErrorNote>
      <ul className="people">
        {data?.map((e) => (
          <li key={e.id}>
            <span>
              <strong>
                <bdi>{e.name}</bdi>
              </strong> <span className="quiet">{e.role === 'owner' ? t('employee.owner') : e.active ? t('employee.on') : t('employee.off')}</span>
            </span>
            <button onClick={() => setDialog(e)}>{t('employee.changePassword')}</button>
            {e.id !== me.id && <button onClick={() => setActive(e)}>{e.active ? t('employee.switchOff') : t('employee.switchOn')}</button>}
          </li>
        ))}
      </ul>
      {dialog && (
        <EmployeeDialog
          employee={dialog}
          isMe={dialog.id === me.id}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            reload();
          }}
        />
      )}
    </>
  );
}

function EmployeeDialog({ employee, isMe, onClose, onDone }) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const { submit, busy, error } = useSubmit(async () => {
    if (employee.id) await api(`/employees/${employee.id}`, { method: 'PUT', body: { password } });
    else await api('/employees', { method: 'POST', body: { name, password } });
    onDone();
  });
  return (
    <Dialog title={employee.id ? t('employee.changeFor', { name: employee.name }) : t('employee.add')} onClose={onClose}>
      <form onSubmit={submit}>
        {!employee.id && (
          <Field label={t('name')}>
            <input required maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        <Field label={t('password')} hint={`${t('passwordHint', { min: 8 })} ${isMe ? t('employee.signInAgain') : ''}`}>
          <input type="password" required minLength={8} maxLength={200} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} label={employee.id ? t('employee.changePassword') : t('employee.add')} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

export function SignIn({ needsSetup, onDone }) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const { submit, busy, error } = useSubmit(async () => {
    await api(needsSetup ? '/setup' : '/login', { method: 'POST', body: { name, password } });
    await onDone();
  });
  return (
    <main className="sign-in">
      <GlassIcon position="front" />
      <h1>Hamid Service</h1>
      <p>{needsSetup ? t('signIn.setup') : t('signIn.intro')}</p>
      <form onSubmit={submit}>
        <Field label={t('name')}>
          <input required autoFocus maxLength={60} autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t('password')} hint={needsSetup ? t('passwordHint', { min: 8 }) : null}>
          <input type="password" required minLength={needsSetup ? 8 : undefined} maxLength={200} autoComplete={needsSetup ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} label={needsSetup ? t('signIn.create') : t('signIn.button')} />
      </form>
    </main>
  );
}
