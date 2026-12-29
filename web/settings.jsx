import { Banknote, CircleCheck, DatabaseBackup, Download, FileSpreadsheet, RefreshCw, Save, Settings as SettingsIcon, TriangleAlert, Usb } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { CURRENCIES, LOCALES } from '../locales/index.js';
import { api, useLoad, useSubmit } from './api.js';
import { dateTime, language, t } from './i18n.js';
import { ErrorNote, Field } from './parts.jsx';
import { notify } from './toasts.jsx';

export function Settings({ currency, onChange }) {
  const [error, setError] = useState(null);
  const names = new Intl.DisplayNames(LOCALES[language()], { type: 'currency' });
  const choose = async (e) => {
    setError(null);
    try {
      await api('/settings', { method: 'PUT', body: { currency: e.target.value } });
      await onChange();
      notify({ title: t('toast.saved') });
    } catch (problem) {
      setError(problem.message);
    }
  };
  return (
    <>
      <h1>
        <SettingsIcon />
        {t('nav.settings')}
      </h1>
      <ErrorNote>{error}</ErrorNote>
      <section className="narrow">
        <Field icon={Banknote} label={t('settings.currency')} hint={t('settings.currencyHint')}>
          <select value={currency} onChange={choose}>
            <option value="">{t('settings.noCurrency')}</option>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {names.of(c)} ({c})
              </option>
            ))}
          </select>
        </Field>
      </section>
      <Backups />
      <section>
        <h2>
          <FileSpreadsheet />
          {t('import.title')}
        </h2>
        <p>{t('import.intro')}</p>
        <p>
          <Link to="/import">{t('import.title')}</Link>
        </p>
      </section>
    </>
  );
}

const isOld = (s) => s.on && s.last && Date.now() - new Date(s.last) > 2 * 86_400_000;

/** Tells the owner on the dashboard only when a backup needs their attention. */
export function BackupAlert() {
  const { data: s } = useLoad('/settings/backups');
  if (!s?.on || !(s.problem || isOld(s) || !s.second)) return null;
  return (
    <p className="notice">
      <TriangleAlert />
      <span>
        {s.problem ? t('backup.failed') : isOld(s) ? t('backup.old') : t('backup.secondNone')} <Link to="/settings">{t('backup.open')}</Link>
      </span>
    </p>
  );
}

function Backups() {
  const { data: s, error, reload } = useLoad('/settings/backups');
  const [typed, setTyped] = useState(null);
  const run = useSubmit(async () => {
    const after = await api('/settings/backups', { method: 'POST', body: typed === null ? {} : { second: typed } });
    setTyped(null);
    reload();
    if (!after.problem) notify({ icon: DatabaseBackup, title: t('toast.backedUp') });
  });
  if (!s) return <ErrorNote>{error}</ErrorNote>;
  const when = (time) => (time ? dateTime(time) : t('backup.never'));
  return (
    <section className="narrow">
      <h2>
        <DatabaseBackup />
        {t('backup.title')}
      </h2>
      <p>{s.on ? t('backup.daily') : t('backup.demo')}</p>
      {s.problem && <ErrorNote>{t('backup.failed')}</ErrorNote>}
      {s.on && (
        <>
          <dl className="facts">
            <dt>{t('backup.last')}</dt>
            <dd>
              {s.last && !isOld(s) && <CircleCheck />} {when(s.last)}
            </dd>
            <dt>{t('backup.copies')}</dt>
            <dd>{s.copies}</dd>
            <dt>{t('backup.folder')}</dt>
            <dd>
              <bdi dir="ltr">{s.folder}</bdi>
            </dd>
            {s.second && (
              <>
                <dt>{t('backup.secondLast')}</dt>
                <dd>{when(s.copied)}</dd>
              </>
            )}
          </dl>
          <form onSubmit={run.submit}>
            <Field icon={Usb} label={t('backup.second')} hint={s.here ? t('backup.secondHint') : t('backup.secondHere')}>
              <input dir="ltr" disabled={!s.here} value={typed ?? s.second} onChange={(e) => setTyped(e.target.value)} />
            </Field>
            {!s.second && typed === null && (
              <p className="notice">
                <TriangleAlert />
                <span>{t('backup.secondNone')}</span>
              </p>
            )}
            <ErrorNote>{run.error}</ErrorNote>
            <div className="buttons">
              <button className="primary" disabled={run.busy}>
                {typed === null ? <RefreshCw /> : <Save />}
                {typed === null ? t('backup.now') : t('backup.save')}
              </button>
              <a className="button" href="/api/backup" download>
                <Download />
                {t('backup.download')}
              </a>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
