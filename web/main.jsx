import '@fontsource-variable/inter';
import '@fontsource-variable/noto-sans-arabic';
import './styles.css';
import { Bookmark, Car, ChartColumn, ChevronRight, Ellipsis, FileSpreadsheet, History as HistoryIcon, Languages, LayoutDashboard, LogOut, Package, RefreshCw, Settings as SettingsIcon, Truck, User, UserRound, Users, Warehouse } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router';
import { api } from './api.js';
import { setBrands, useBrands } from './brand-store.js';
import { Cars } from './cars.jsx';
import { Customer, Customers, Reservations } from './customers.jsx';
import { language, setCurrency, setLanguage, t } from './i18n.js';
import { Import } from './import.jsx';
import { InstallButton } from './install.jsx';
import { Orders } from './orders.jsx';
import { Dashboard, Employees, History, Inventory, Product, Sections } from './pages.jsx';
import { ErrorNote, GlassIcon, IconTile, Me } from './parts.jsx';
import { Reports } from './reports.jsx';
import { SignIn } from './signin.jsx';
import { SearchBar } from './SearchBar.jsx';
import { Settings } from './settings.jsx';
import { Toasts } from './toasts.jsx';

const Tools = ({ onLanguage }) => (
  <>
    <InstallButton />
    <button lang={language() === 'ar' ? 'en' : 'ar'} onClick={onLanguage}>
      <Languages />
      <span>{language() === 'ar' ? 'English' : 'العربية'}</span>
    </button>
  </>
);

/** The pages this person can open. Phones show the first few in the tab bar and the rest under More. */
const pagesFor = (isOwner) =>
  [
    { to: '/', icon: LayoutDashboard, name: t('nav.dashboard'), onPhone: true },
    { to: '/inventory', icon: Package, name: t('nav.inventory'), onPhone: true },
    { to: '/customers', icon: UserRound, name: t('nav.customers'), onPhone: true },
    { to: '/reservations', icon: Bookmark, color: 'orange', name: t('nav.reservations') },
    { to: '/orders', icon: Truck, color: 'blue', name: t('nav.orders') },
    { to: '/cars', icon: Car, color: 'teal', name: t('nav.cars') },
    { to: '/sections', icon: Warehouse, color: 'purple', name: t('nav.sections') },
    { to: '/history', icon: HistoryIcon, name: t('nav.history'), onPhone: true },
    isOwner && { to: '/reports', icon: ChartColumn, color: 'green', name: t('nav.reports') },
    isOwner && { to: '/employees', icon: Users, color: 'red', name: t('nav.employees') },
    isOwner && { to: '/settings', icon: SettingsIcon, color: 'grey', name: t('nav.settings') },
  ].filter(Boolean);

const More = ({ pages, isOwner }) => (
  <>
    <h1>
      {t('nav.more')}
    </h1>
    <ul className="more">
      {[...pages.filter((p) => !p.onPhone), ...(isOwner ? [{ to: '/import', icon: FileSpreadsheet, color: 'green', name: t('import.title') }] : [])].map(({ to, icon, color, name }) => (
        <li key={to}>
          <Link to={to}>
            <IconTile icon={icon} color={color} />
            {name}
            <ChevronRight className="turns" />
          </Link>
        </li>
      ))}
    </ul>
  </>
);

/** Redraws everything when the language changes, so every text is read again. */
function Root() {
  const [current, setCurrent] = useState(language);
  const toggle = () => {
    setLanguage(current === 'ar' ? 'en' : 'ar');
    setCurrent(language());
  };
  return (
    <>
      <App key={current} onLanguage={toggle} />
      <Toasts />
    </>
  );
}

function App({ onLanguage }) {
  // Every page shows brands, so all are drawn again when one is added.
  useBrands();
  const [session, setSession] = useState(null);
  const [error, setError] = useState(null);
  const refresh = useCallback(
    () =>
      api('/session')
        .then((s) => {
          setCurrency(s.currency);
          setBrands(s.brands);
          setSession(s);
          setError(null);
        })
        .catch((e) => setError(e.message)),
    [],
  );
  useEffect(() => {
    refresh();
    window.addEventListener('signed-out', refresh);
    return () => window.removeEventListener('signed-out', refresh);
  }, [refresh]);

  if (!session)
    return error ? (
      <main className="sign-in">
        <ErrorNote>{error}</ErrorNote>
        <button onClick={refresh}>
          <RefreshCw />
          {t('app.tryAgain')}
        </button>
      </main>
    ) : null;
  const me = session.employee;
  if (!me) return <SignIn needsSetup={session.needsSetup} onDone={refresh} tools={<Tools onLanguage={onLanguage} />} />;

  const signOut = () => api('/logout', { method: 'POST' }).then(refresh, (e) => setError(e.message));
  const isOwner = me.role === 'owner';
  const pages = pagesFor(isOwner);
  return (
    <Me value={me}>
    <div className="app">
      <aside className="side">
        <Link className="brand" to="/">
          <span className="app-mark">
            <GlassIcon position="front" />
          </span>
          <span>Hamid Service</span>
        </Link>
        <nav aria-label={t('nav.main')}>
          {pages.map(({ to, icon: Icon, name, onPhone }) => (
            <NavLink key={to} to={to} end={to === '/'} className={onPhone ? undefined : 'wide-only'}>
              <Icon />
              {name}
            </NavLink>
          ))}
          <NavLink to="/more" className="phone-only">
            <Ellipsis />
            {t('nav.more')}
          </NavLink>
        </nav>
        <div className="account">
          <Tools onLanguage={onLanguage} />
          <span className="me">
            <User />
            <bdi>{me.name}</bdi>
          </span>
          <button onClick={signOut}>
            <LogOut className="turns" />
            <span className="word">{t('app.signOut')}</span>
          </button>
        </div>
      </aside>
      <header className="bar">
        <SearchBar />
      </header>
      <main>
        <ErrorNote>{error}</ErrorNote>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/inventory" element={<Inventory />} />
          <Route path="/products/:id" element={<Product />} />
          <Route path="/cars" element={<Cars />} />
          <Route path="/sections" element={<Sections isOwner={isOwner} />} />
          <Route path="/history" element={<History />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/customers/:id" element={<Customer />} />
          <Route path="/reservations" element={<Reservations />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/more" element={<More pages={pages} isOwner={isOwner} />} />
          {isOwner && (
            <>
              <Route path="/employees" element={<Employees me={me} />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/settings" element={<Settings currency={session.currency} onChange={refresh} />} />
              <Route path="/import" element={<Import />} />
            </>
          )}
          <Route path="*" element={<p className="empty">{t('app.noPage')} <Link to="/">{t('app.goHome')}</Link></p>} />
        </Routes>
      </main>
    </div>
    </Me>
  );
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <Root />
  </BrowserRouter>,
);
