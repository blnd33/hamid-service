import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router';
import { api } from './api.js';
import { Dashboard, Employees, History, Inventory, Product, Sections, SignIn } from './pages.jsx';
import { ErrorNote } from './parts.jsx';
import { SearchBar } from './SearchBar.jsx';

function App() {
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
        <button onClick={refresh}>Try again</button>
      </main>
    ) : null;
  const me = session.employee;
  if (!me) return <SignIn needsSetup={session.needsSetup} onDone={refresh} />;

  const signOut = () => api('/logout', { method: 'POST' }).then(refresh, (e) => setError(e.message));
  const isOwner = me.role === 'owner';
  return (
    <>
      <header className="bar">
        <div className="bar-top">
          <Link className="brand" to="/">
            Hamid Service
          </Link>
          <nav aria-label="Main">
            <NavLink to="/" end>Dashboard</NavLink>
            <NavLink to="/inventory">Inventory</NavLink>
            <NavLink to="/sections">Sections</NavLink>
            <NavLink to="/history">History</NavLink>
            {isOwner && <NavLink to="/employees">Employees</NavLink>}
          </nav>
          <span className="who">
            {me.name} <button onClick={signOut}>Sign out</button>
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
          <Route path="*" element={<p className="empty">This page does not exist. <Link to="/">Go to the dashboard</Link></p>} />
        </Routes>
      </main>
    </>
  );
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
