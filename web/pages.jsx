import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, useLoad, useSubmit } from './api.js';
import { ProductDialog, StockDialog } from './forms.jsx';
import { Availability, Dialog, ErrorNote, Field, FormButtons, GlassIcon, Movements, ProductLine, carName, pieces, windowName } from './parts.jsx';

export function Dashboard() {
  const { data: s, error } = useLoad('/summary');
  const { data: sections } = useLoad('/sections');
  const { data: moves } = useLoad('/movements?limit=8');
  if (!s) return <ErrorNote>{error}</ErrorNote>;
  return (
    <>
      <h1>
        {pieces(s.pieces)} in stock across {s.products.toLocaleString()} {s.products === 1 ? 'window' : 'windows'}
      </h1>
      <p className="quiet">{s.soldToday ? `${pieces(s.soldToday)} sold today.` : 'Nothing sold yet today.'}</p>
      {sections && <Racks sections={sections} />}
      <div className="columns">
        <section>
          <h2>Latest movements</h2>
          {moves?.length ? <Movements items={moves} /> : <p className="empty">Sales, transfers and new stock will appear here.</p>}
        </section>
        <section>
          <h2>Out of stock{s.outOfStock.total > 0 && ` (${s.outOfStock.total.toLocaleString()})`}</h2>
          {s.outOfStock.total ? (
            <ul className="plain">
              {s.outOfStock.items.map((p) => (
                <li key={p.id}>
                  <Link to={`/products/${p.id}`}>
                    {carName(p)} {p.year} {windowName(p).toLowerCase()}
                    {p.variant && `, ${p.variant}`}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Every window is in stock.</p>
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
        No storage sections yet. The owner can add them on the <Link to="/sections">Sections page</Link>.
      </p>
    );
  return (
    <ul className="racks">
      {sections.map((s) => (
        <li key={s.id}>
          <Link to={`/inventory?section=${s.id}`}>{s.name}</Link>
          <span className="rack" aria-hidden="true">
            <span style={{ width: `${(s.pieces / most) * 100}%` }} />
          </span>
          <span className="rack-count">{pieces(s.pieces)}</span>
          {onRename && <button onClick={() => onRename(s)}>Rename</button>}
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
        <h1>{q ? `Matches for “${q}”` : 'Inventory'}</h1>
        <button className="primary" onClick={() => setAdding(true)}>
          Add window
        </button>
      </header>
      <div className="filters">
        <Field label="Section">
          <select value={section} onChange={(e) => change({ section: e.target.value })}>
            <option value="">All sections</option>
            {sections?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        {q && <button onClick={() => change({ q: '' })}>Clear search</button>}
        {data && (
          <span className="quiet">
            {data.total.toLocaleString()} {data.total === 1 ? 'window' : 'windows'}
          </span>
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
      {data?.total === 0 && <p className="empty">{q || section ? 'No windows here. Change the search or the section.' : 'No windows yet. Add the first one.'}</p>}
      {data?.total > PAGE && (
        <nav className="pager" aria-label="Pages">
          <button disabled={!page} onClick={() => change({ page: String(page - 1 || '') })}>
            Previous
          </button>
          <span>
            Page {page + 1} of {Math.ceil(data.total / PAGE)}
          </span>
          <button disabled={(page + 1) * PAGE >= data.total} onClick={() => change({ page: String(page + 1) })}>
            Next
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
            {carName(p)} {p.year}
          </h1>
          <p>
            {windowName(p)} window{p.variant && `, ${p.variant}`} <span className="code">{p.code}</span>
          </p>
        </div>
        <button onClick={() => setDialog({ edit: true })}>Edit</button>
      </header>
      <ErrorNote>{error}</ErrorNote>
      <table className="stock">
        <caption>Where it is stored</caption>
        <thead>
          <tr>
            <th scope="col">Section</th>
            <th scope="col">Quantity</th>
            <th scope="col">
              <span className="hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {p.locations.map((l) => (
            <tr key={l.sectionId}>
              <th scope="row">{l.section}</th>
              <td>{l.quantity}</td>
              <td className="buttons">
                {[['sell', 'Sell'], ['transfer', 'Transfer'], ['remove', 'Remove']].map(([action, label]) => (
                  <button key={action} aria-label={`${label} from ${l.section}`} onClick={() => setDialog({ action, from: l.sectionId })}>
                    {label}
                  </button>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td>{p.total}</td>
            <td className="buttons">
              <Availability total={p.total} />
              <button className="primary" onClick={() => setDialog({ action: 'add' })}>
                Add stock
              </button>
            </td>
          </tr>
        </tfoot>
      </table>
      <h2>Movement history</h2>
      {moves?.length ? <Movements items={moves} showProduct={false} /> : <p className="empty">No movements yet. Add stock to a section to start.</p>}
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
      <h1>Movement history</h1>
      <ErrorNote>{error ?? more.error}</ErrorNote>
      {data?.length === 0 ? <p className="empty">Sales, transfers and new stock will appear here.</p> : <Movements items={items} />}
      {data?.length === 50 && !ended && (
        <button onClick={more.submit} disabled={more.busy}>
          Show older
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
        <h1>Sections</h1>
        {isOwner && (
          <button className="primary" onClick={() => setEditing({ name: '' })}>
            Add section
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
    <Dialog title={section.id ? 'Rename section' : 'Add section'} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Section name">
          <input required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} label={section.id ? 'Save name' : 'Add section'} onCancel={onClose} />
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
        <h1>Employees</h1>
        <button className="primary" onClick={() => setDialog({})}>
          Add employee
        </button>
      </header>
      <ErrorNote>{error ?? switchError}</ErrorNote>
      <ul className="people">
        {data?.map((e) => (
          <li key={e.id}>
            <span>
              <strong>{e.name}</strong> <span className="quiet">{e.role === 'owner' ? 'Owner' : e.active ? 'Can sign in' : 'Switched off'}</span>
            </span>
            <button onClick={() => setDialog(e)}>Change password</button>
            {e.id !== me.id && <button onClick={() => setActive(e)}>{e.active ? 'Switch off' : 'Switch on'}</button>}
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
    <Dialog title={employee.id ? `Change password for ${employee.name}` : 'Add employee'} onClose={onClose}>
      <form onSubmit={submit}>
        {!employee.id && (
          <Field label="Name">
            <input required maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        <Field label="Password" hint={`At least 8 characters.${isMe ? ' You will need to sign in again.' : ''}`}>
          <input type="password" required minLength={8} maxLength={200} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} label={employee.id ? 'Change password' : 'Add employee'} onCancel={onClose} />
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
      <p>{needsSetup ? 'Create the owner account to get started. The owner adds sections and employees.' : 'Sign in to find and move stock.'}</p>
      <form onSubmit={submit}>
        <Field label="Name">
          <input required autoFocus maxLength={60} autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Password" hint={needsSetup ? 'At least 8 characters.' : null}>
          <input type="password" required minLength={needsSetup ? 8 : undefined} maxLength={200} autoComplete={needsSetup ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} label={needsSetup ? 'Create owner account' : 'Sign in'} />
      </form>
    </main>
  );
}
