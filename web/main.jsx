import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/noto-sans-arabic/wdth.css';
import './styles.css';
import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router';
import { api } from './api.js';
import { language, setLanguage, t } from './i18n.js';
import { InstallButton } from './install.jsx';
import { Dashboard, Employees, History, Inventory, Product, Sections, SignIn } from './pages.jsx';
import { ErrorNote } from './parts.jsx';
import { SearchBar } from './SearchBar.jsx';

const Tools = ({ onLanguage }) => (
  <>
    <InstallButton />
    <button lang={language() === 'ar' ? 'en' : 'ar'} onClick={onLanguage}>
      {language() === 'ar' ? 'English' : 'العربية'}
    </button>
  </>
);

/** Redraws everything when the language changes, so every text is read again. */
function Root() {
  const [current, setCurrent] = useState(language);
  const toggle = () => {
    setLanguage(current === 'ar' ? 'en' : 'ar');
    setCurrent(language());
  };
  return <App key={current} onLanguage={toggle} />;
}

function App({ onLanguage }) {
  const [session, setSession] = useState(null);
  const [error, setError] = useState(null);
  const refresh = useCallback(
    () =>
      api('/session')
        .then((s) => {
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
        <button onClick={refresh}>{t('app.tryAgain')}</button>
      </main>
    ) : null;
  const me = session.employee;
  if (!me) return (
      <>
        <div className="corner">
          <Tools onLanguage={onLanguage} />
        </div>
        <SignIn needsSetup={session.needsSetup} onDone={refresh} />
      </>
    );

  const signOut = () => api('/logout', { method: 'POST' }).then(refresh, (e) => setError(e.message));
  const isOwner = me.role === 'owner';
  return (
    <>
      <header className="bar">
        <div className="bar-top">
          <Link className="brand" to="/">
            Hamid Service
          </Link>
          <nav aria-label={t('nav.main')}>
            <NavLink to="/" end>{t('nav.dashboard')}</NavLink>
            <NavLink to="/inventory">{t('nav.inventory')}</NavLink>
            <NavLink to="/sections">{t('nav.sections')}</NavLink>
            <NavLink to="/history">{t('nav.history')}</NavLink>
            {isOwner && <NavLink to="/employees">{t('nav.employees')}</NavLink>}
          </nav>
          <span className="who">
            <bdi>{me.name}</bdi>
            <button onClick={signOut}>{t('app.signOut')}</button>
            <Tools onLanguage={onLanguage} />
          </span>
        </div>
        <SearchBar />
      </header>
      <main>
        <ErrorNote>{error}</ErrorNote>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/inventory" element={<Inventory />} />
          <Route path="/products/:id" element={<Product />} />
          <Route path="/sections" element={<Sections isOwner={isOwner} />} />
          <Route path="/history" element={<History />} />
          {isOwner && <Route path="/employees" element={<Employees me={me} />} />}
          <Route path="*" element={<p className="empty">{t('app.noPage')} <Link to="/">{t('app.goHome')}</Link></p>} />
        </Routes>
      </main>
    </>
  );
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <Root />
  </BrowserRouter>,
);
