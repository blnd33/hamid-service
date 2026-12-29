import { useCallback, useEffect, useState } from 'react';
import { errorText, t } from './i18n.js';

/** Calls the shop server. Throws an Error with a message fit to show. */
export async function api(path, { method = 'GET', body, signal } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      signal,
      // A photo is sent as it is; everything else as JSON.
      headers: body && { 'content-type': body instanceof Blob ? body.type : 'application/json' },
      body: body instanceof Blob ? body : body && JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error(t('error.offline'));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== '/login') window.dispatchEvent(new Event('signed-out'));
    throw new Error(errorText(data));
  }
  return data;
}

/** Loads a path, and again whenever the person returns to this window. Null loads nothing. */
export function useLoad(path) {
  const [state, setState] = useState({ path: null, data: null, error: null });
  const [turn, setTurn] = useState(0);
  const reload = useCallback(() => setTurn((t) => t + 1), []);

  useEffect(() => {
    if (path === null) return;
    const stop = new AbortController();
    api(path, { signal: stop.signal })
      .then((data) => setState({ path, data, error: null }))
      .catch((error) => {
        if (!stop.signal.aborted) setState((s) => ({ path, data: s.path === path ? s.data : null, error: error.message }));
      });
    return () => stop.abort();
  }, [path, turn]);

  useEffect(() => {
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);

  // `data` keeps the previous answer while the next loads; `isCurrent` says which it is.
  return { data: state.data, error: state.error, isCurrent: state.path === path, reload };
}

/** Tracks one form submission at a time. */
export function useSubmit(work) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const submit = async (event) => {
    event?.preventDefault();
    // A form in a dialog opened from another form would send that one too.
    event?.stopPropagation();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return { submit, busy, error };
}

// crypto.randomUUID is missing on phones that open the site over plain http.
export const newRequestId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16)).join('-');
