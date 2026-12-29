import { CircleAlert, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, useSubmit } from './api.js';
import { t } from './i18n.js';
import { GlassIcon } from './parts.jsx';

/** The first screen: signs in, or creates the owner account on a new system. `tools` sit at the top. */
export function SignIn({ needsSetup, onDone, tools }) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const passwordBox = useRef(null);
  const { submit, busy, error } = useSubmit(async () => {
    await api(needsSetup ? '/setup' : '/login', { method: 'POST', body: { name, password } });
    await onDone();
  });
  // Ready to type again after a mistake.
  useEffect(() => {
    if (error) passwordBox.current.select();
  }, [error]);
  return (
    <div className="welcome">
      <header>{tools}</header>
      <main>
        <span className="app-mark">
          <GlassIcon position="front" />
        </span>
        <h1>Hamid Service</h1>
        <p>{needsSetup ? t('signIn.setup') : t('signIn.intro')}</p>
        <form onSubmit={submit}>
          <div className={error ? 'joined wrong' : 'joined'}>
            <label>
              <input required autoFocus maxLength={60} autoComplete="username" autoCapitalize="none" spellCheck="false" placeholder=" " aria-describedby={error ? 'sign-in-error' : undefined} value={name} onChange={(e) => setName(e.target.value)} />
              <span>{t('name')}</span>
            </label>
            <label>
              <input
                ref={passwordBox}
                type={shown ? 'text' : 'password'}
                required
                minLength={needsSetup ? 8 : undefined}
                maxLength={200}
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                autoCapitalize="none"
                spellCheck="false"
                placeholder=" "
                aria-describedby={error ? 'sign-in-error' : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <span>{t('password')}</span>
            </label>
            <button type="button" className="reveal" aria-label={shown ? t('signIn.hide') : t('signIn.show')} title={shown ? t('signIn.hide') : t('signIn.show')} onClick={() => setShown(!shown)}>
              {shown ? <EyeOff /> : <Eye />}
            </button>
          </div>
          {error && (
            <p className="mistake" id="sign-in-error" role="alert">
              <CircleAlert />
              {error}
            </p>
          )}
          {needsSetup && <p className="help">{t('passwordHint', { min: 8 })}</p>}
          <button className="go" disabled={busy} aria-busy={busy}>
            {busy && <LoaderCircle className="spin" />}
            {needsSetup ? t('signIn.create') : t('signIn.button')}
          </button>
          {!needsSetup && <p className="help">{t('signIn.forgot')}</p>}
        </form>
      </main>
    </div>
  );
}
