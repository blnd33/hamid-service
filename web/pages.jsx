import {
  Banknote, Bookmark, Boxes, Car, ChevronLeft, ChevronRight, CircleCheck, FilterX, History as HistoryIcon, KeyRound, LayoutDashboard, LayoutGrid, Lock, LogIn, Package, PackagePlus, PackageSearch, PackageX,
  Layers, Pencil, Plus, Settings2, Shield, ShoppingCart, TriangleAlert, User, UserCheck, UserPlus, UserX, Users, Warehouse,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, useLoad, useSubmit } from './api.js';
import { POSITIONS } from '../locales/glass.js';
import { ReservationList } from './customers.jsx';
import { ProductDialog, ReserveDialog, ReturnDialog, StockDialog } from './forms.jsx';
import { money, t } from './i18n.js';
import { ACTION_ICON, Availability, BrandLogo, Dialog, Empty, ErrorNote, Field, FormButtons, GlassIcon, Movements, ProductLine, ProductName, brandName, carName, detailNames, pieces, useIsOwner, windowName } from './parts.jsx';
import { Photos } from './photos.jsx';
import { BackupAlert } from './settings.jsx';
import { notify } from './toasts.jsx';

export function Dashboard() {
  const { data: s, error } = useLoad('/summary');
  const { data: sections } = useLoad('/sections');
  const { data: moves } = useLoad('/movements?limit=8');
  const { data: brands } = useLoad('/brands');
  const isOwner = useIsOwner();
  if (!s) return <ErrorNote>{error}</ErrorNote>;
  return (
    <>
      <h1>
        <LayoutDashboard />
        {t('nav.dashboard')}
      </h1>
      {isOwner && <BackupAlert />}
      <ul className="stats">
        <Stat icon={Boxes} label={t('stat.pieces')} value={s.pieces} to="/inventory" />
        <Stat icon={Car} label={t('stat.windows')} value={s.products} to="/inventory" />
        <Stat icon={ShoppingCart} label={t('stat.sold')} value={s.soldToday} to="/history" />
        <Stat icon={TriangleAlert} label={t('stat.low')} value={s.low} to="/inventory?stock=low" alert="low" />
        <Stat icon={PackageX} label={t('stock.out')} value={s.outOfStock.total} to="/inventory?stock=out" alert="out" />
      </ul>
      {brands?.length > 0 && (
        <section>
          <h2>
            <LayoutGrid />
            {t('home.brands')}
          </h2>
          <ul className="brands">
            {brands.map((b) => (
              <li key={b.brand}>
                <Link to={`/inventory?brand=${encodeURIComponent(b.brand)}`}>
                  <BrandLogo brand={b.brand} />
                  <strong>
                    <bdi>{brandName(b.brand)}</bdi>
                  </strong>
                  <span className="quiet">{pieces(b.pieces)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {sections && (
        <section>
          <h2>
            <Warehouse />
            {t('nav.sections')}
          </h2>
          <Racks sections={sections} />
        </section>
      )}
      <div className="columns">
        <section>
          <h2>
            <HistoryIcon />
            {t('home.latest')}
          </h2>
          {moves?.length ? <Movements items={moves} /> : <Empty icon={HistoryIcon}>{t('move.none')}</Empty>}
        </section>
        <section>
          <h2>
            <PackageX />
            {s.outOfStock.total ? t('home.outCount', { count: s.outOfStock.total }) : t('stock.out')}</h2>
          {s.outOfStock.total ? (
            <ul className="plain">
              {s.outOfStock.items.map((p) => (
                <li key={p.id}>
                  <BrandLogo brand={p.brand} />
                  <Link to={`/products/${p.id}`}>
                    <ProductName product={p} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={CircleCheck}>{t('home.allIn')}</Empty>
          )}
        </section>
      </div>
    </>
  );
}

function Stat({ icon: Icon, label, value, to, alert }) {
  return (
    <li className={value && alert ? `stat ${alert}` : 'stat'}>
      <Link to={to}>
        <Icon />
        <b>{value.toLocaleString('en')}</b>
        <span>{label}</span>
      </Link>
    </li>
  );
}

/** Sections drawn as racks; each bar is a share of the fullest section. */
function Racks({ sections, onRename }) {
  const most = Math.max(1, ...sections.map((s) => s.pieces));
  if (!sections.length)
    return (
      <Empty icon={Warehouse}>
        <Link to="/sections">{t('sections.none')}</Link>
      </Empty>
    );
  return (
    <ul className="racks">
      {sections.map((s) => (
        <li key={s.id}>
          <Warehouse />
          <Link to={`/inventory?section=${s.id}`}>
            <bdi>{s.name}</bdi>
          </Link>
          <span className="rack" aria-hidden="true">
            <span style={{ width: `${(s.pieces / most) * 100}%` }} />
          </span>
          <span className="rack-count">{pieces(s.pieces)}</span>
          {onRename && <button onClick={() => onRename(s)}>
              <Pencil />
              {t('section.rename')}</button>}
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
  const brand = params.get('brand') ?? '';
  const stock = params.get('stock') ?? '';
  const position = params.get('type') ?? '';
  const { data: brands } = useLoad('/brands');
  const page = Math.max(0, Number.parseInt(params.get('page'), 10) || 0);
  const query = new URLSearchParams({ q, limit: PAGE, offset: page * PAGE, ...(section && { sectionId: section }), ...(brand && { brand }), ...(stock && { stock }), ...(position && { position }) });
  const { data, error } = useLoad(`/products?${query}`);
  const change = (next) => {
    const all = { q, section, brand, stock, type: position, page: '', ...next };
    setParams(Object.fromEntries(Object.entries(all).filter(([, v]) => v)));
  };
  return (
    <>
      <header className="heading">
        <h1>
          {brand ? <BrandLogo brand={brand} /> : <Package />}
          {q ? t('inventory.matches', { query: q }) : brand ? brandName(brand) : t('inventory.title')}
        </h1>
        <button className="primary" onClick={() => setAdding(true)}>
          <Plus />
          {t('product.add')}
        </button>
      </header>
      <div className="filters">
        <Field icon={Car} label={t('product.brand')}>
          <select value={brand} onChange={(e) => change({ brand: e.target.value })}>
            <option value="">{t('inventory.allBrands')}</option>
            {brands?.map((b) => (
              <option key={b.brand} value={b.brand}>
                {brandName(b.brand)}
              </option>
            ))}
          </select>
        </Field>
        <Field icon={Layers} label={t('inventory.type')}>
          <select value={position} onChange={(e) => change({ type: e.target.value })}>
            <option value="">{t('inventory.allTypes')}</option>
            {Object.keys(POSITIONS).map((p) => (
              <option key={p} value={p}>
                {t(`position.${p}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field icon={CircleCheck} label={t('inventory.stock')}>
          <select value={stock} onChange={(e) => change({ stock: e.target.value })}>
            <option value="">{t('inventory.anyStock')}</option>
            <option value="available">{t('stock.available')}</option>
            <option value="low">{t('stock.low')}</option>
            <option value="out">{t('stock.out')}</option>
          </select>
        </Field>
        <Field icon={Warehouse} label={t('inventory.section')}>
          <select value={section} onChange={(e) => change({ section: e.target.value })}>
            <option value="">{t('inventory.allSections')}</option>
            {sections?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        {(q || section || brand || stock || position) && (
          <button onClick={() => change({ q: '', section: '', brand: '', stock: '', type: '' })}>
            <FilterX />
            {t('inventory.clear')}
          </button>
        )}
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
      {data?.total === 0 && <Empty icon={PackageSearch}>{q || section || brand || stock || position ? t('inventory.noneHere') : t('inventory.none')}</Empty>}
      {data?.total > PAGE && (
        <nav className="pager" aria-label={t('inventory.pages')}>
          <button disabled={!page} onClick={() => change({ page: String(page - 1 || '') })}>
            <ChevronLeft className="turns" />
            {t('inventory.previous')}
          </button>
          <span>
            {t('inventory.page', { page: page + 1, last: Math.ceil(data.total / PAGE) })}
          </span>
          <button disabled={(page + 1) * PAGE >= data.total} onClick={() => change({ page: String(page + 1) })}>
            {t('inventory.next')}
            <ChevronRight className="turns" />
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
  const { data: held, reload: reloadHeld } = useLoad(`/reservations?productId=${id}`);
  const isOwner = useIsOwner();
  const [dialog, setDialog] = useState(null);
  if (!p || !isCurrent) return <ErrorNote>{error}</ErrorNote>;
  const close = () => setDialog(null);
  const refresh = () => {
    reload();
    reloadMoves();
    reloadHeld();
  };
  const done = () => {
    close();
    refresh();
  };
  const details = detailNames(p);
  return (
    <>
      <header className="heading product">
        <BrandLogo brand={p.brand} />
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
        <button onClick={() => setDialog({ edit: true })}>
          <Pencil />
          {t('product.editButton')}
        </button>
      </header>
      <ErrorNote>{error}</ErrorNote>
      {(p.price !== null || details.length > 0 || p.cars.length > 0) && (
        <dl className="facts">
          {p.price !== null && (
            <>
              <dt>
                <Banknote /> {t('product.price')}
              </dt>
              <dd>
                <b>{money(p.price)}</b>
              </dd>
            </>
          )}
          {isOwner && p.cost !== null && (
            <>
              <dt>
                <Lock /> {t('product.cost')}
              </dt>
              <dd>{money(p.cost)}</dd>
            </>
          )}
          {details.length > 0 && (
            <>
              <dt>
                <Settings2 /> {t('feature.label')}
              </dt>
              <dd>{details.join(t('comma'))}</dd>
            </>
          )}
          {p.cars.length > 0 && (
            <>
              <dt>
                <Car /> {t('product.cars')}
              </dt>
              <dd>
                {p.cars.map((c, i) => (
                  <bdi key={i} className="car">
                    {carName(c)}
                  </bdi>
                ))}
              </dd>
            </>
          )}
        </dl>
      )}
      <table className="stock">
        <caption>
          <Warehouse /> {t('product.stored')}
        </caption>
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
                {[['sell', t('action.sell')], ['transfer', t('action.transfer')], ['remove', t('action.remove')]].map(([action, label]) => {
                  const Icon = ACTION_ICON[action];
                  return (
                  <button key={action} aria-label={t('action.from', { action: label, section: l.section })} onClick={() => setDialog({ action, from: l.sectionId })}>
                    <Icon />
                    {label}
                  </button>
                  );
                })}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t('product.total')}</th>
            <td>{p.total}</td>
            <td className="buttons">
              {p.reserved > 0 && <span>{t('stock.reservedCount', { count: p.reserved })}</span>}
              {p.onOrder > 0 && <span>{t('stock.onOrder', { count: p.onOrder })}</span>}
              <Availability level={p.level} />
              {p.total > p.reserved && (
                <button onClick={() => setDialog({ reserve: true })}>
                  <Bookmark />
                  {t('reserve.button')}
                </button>
              )}
              <button className="primary" onClick={() => setDialog({ action: 'add' })}>
                <PackagePlus />
                {t('action.addTitle')}
              </button>
            </td>
          </tr>
        </tfoot>
      </table>
      {held?.length > 0 && (
        <section>
          <h2>
            <Bookmark />
            {t('nav.reservations')}
          </h2>
          <ReservationList items={held} onChange={refresh} showProduct={false} />
        </section>
      )}
      <Photos product={p} onChange={reload} />
      <h2 className="spaced">
        <HistoryIcon />
        {t('product.history')}
      </h2>
      {moves?.length ? <Movements items={moves} showProduct={false} onReturn={(sale) => setDialog({ sale })} /> : <Empty icon={HistoryIcon}>{t('product.noHistory')}</Empty>}
      {dialog?.action && <StockDialog product={p} action={dialog.action} fromSectionId={dialog.from} onClose={close} onDone={done} />}
      {dialog?.sale && <ReturnDialog sale={dialog.sale} onClose={close} onDone={done} />}
      {dialog?.reserve && <ReserveDialog product={p} onClose={close} onDone={done} />}
      {dialog?.edit && <ProductDialog product={p} onClose={close} onDone={done} />}
    </>
  );
}

export function History() {
  const [older, setOlder] = useState([]);
  const [ended, setEnded] = useState(false);
  const { data, error, reload } = useLoad('/movements?limit=50');
  const [returning, setReturning] = useState(null);
  // The newest page can refresh on its own, so drop anything already shown.
  const items = data ? [...data, ...older.filter((m) => m.id < data.at(-1)?.id)] : [];
  const more = useSubmit(async () => {
    const next = await api(`/movements?limit=50&before=${items.at(-1).id}`);
    setOlder([...items, ...next]);
    setEnded(next.length < 50);
  });
  return (
    <>
      <h1>
        <HistoryIcon />
        {t('product.history')}
      </h1>
      <ErrorNote>{error ?? more.error}</ErrorNote>
      {data?.length === 0 ? <Empty icon={HistoryIcon}>{t('move.none')}</Empty> : <Movements items={items} onReturn={setReturning} />}
      {data?.length === 50 && !ended && (
        <button onClick={more.submit} disabled={more.busy}>
          {t('history.older')}
        </button>
      )}
      {returning && (
        <ReturnDialog
          sale={returning}
          onClose={() => setReturning(null)}
          onDone={() => {
            // Older pages may hold this sale, so they are read again too.
            setReturning(null);
            setOlder([]);
            setEnded(false);
            reload();
          }}
        />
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
        <h1>
          <Warehouse />
          {t('nav.sections')}
        </h1>
        {isOwner && (
          <button className="primary" onClick={() => setEditing({ name: '' })}>
            <Plus />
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
    notify({ title: section.id ? t('toast.saved') : t('toast.sectionAdded'), text: name });
    onDone();
  });
  return (
    <Dialog icon={Warehouse} title={section.id ? t('section.renameTitle') : t('section.add')} onClose={onClose}>
      <form onSubmit={submit}>
        <Field icon={Warehouse} label={t('section.name')}>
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
      notify({ title: e.active ? t('toast.off', { name: e.name }) : t('toast.on', { name: e.name }) });
      reload();
    } catch (problem) {
      setSwitchError(problem.message);
    }
  };
  return (
    <>
      <header className="heading">
        <h1>
          <Users />
          {t('nav.employees')}
        </h1>
        <button className="primary" onClick={() => setDialog({})}>
          <UserPlus />
          {t('employee.add')}
        </button>
      </header>
      <ErrorNote>{error ?? switchError}</ErrorNote>
      <ul className="people">
        {data?.map((e) => (
          <li key={e.id}>
            {e.role === 'owner' ? <Shield /> : e.active ? <User /> : <UserX />}
            <span>
              <strong>
                <bdi>{e.name}</bdi>
              </strong> <span className="quiet">{e.role === 'owner' ? t('employee.owner') : e.active ? t('employee.on') : t('employee.off')}</span>
            </span>
            <button onClick={() => setDialog(e)}>
              <KeyRound />
              {t('employee.changePassword')}
            </button>
            {e.id !== me.id && <button onClick={() => setActive(e)}>
                {e.active ? <UserX /> : <UserCheck />}
                {e.active ? t('employee.switchOff') : t('employee.switchOn')}</button>}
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
    notify({ title: employee.id ? t('toast.password') : t('toast.employeeAdded'), text: employee.name ?? name });
    onDone();
  });
  return (
    <Dialog icon={employee.id ? KeyRound : UserPlus} title={employee.id ? t('employee.changeFor', { name: employee.name }) : t('employee.add')} onClose={onClose}>
      <form onSubmit={submit}>
        {!employee.id && (
          <Field icon={User} label={t('name')}>
            <input required maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        <Field icon={Lock} label={t('password')} hint={`${t('passwordHint', { min: 8 })} ${isMe ? t('employee.signInAgain') : ''}`}>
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
        <Field icon={User} label={t('name')}>
          <input required autoFocus maxLength={60} autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field icon={Lock} label={t('password')} hint={needsSetup ? t('passwordHint', { min: 8 }) : null}>
          <input type="password" required minLength={needsSetup ? 8 : undefined} maxLength={200} autoComplete={needsSetup ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <FormButtons busy={busy} icon={needsSetup ? UserPlus : LogIn} label={needsSetup ? t('signIn.create') : t('signIn.button')} />
      </form>
    </main>
  );
}
