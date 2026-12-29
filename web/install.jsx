import { Check, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { t } from './i18n.js';
import { Dialog } from './parts.jsx';

let prompt = null;
const listeners = new Set();
const tell = () => listeners.forEach((listener) => listener({}));
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  prompt = event;
});
window.addEventListener('appinstalled', tell);

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(console.error);

const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const device = () => {
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  return /Android/.test(navigator.userAgent) ? 'android' : 'desktop';
};

/** Installs directly where the browser allows it, and explains the steps where it does not. */
export function InstallButton() {
  const [helping, setHelping] = useState(false);
  const [, refresh] = useState();
  useEffect(() => {
    listeners.add(refresh);
    return () => listeners.delete(refresh);
  }, []);
  if (isInstalled()) return null;

  const install = async () => {
    if (!prompt) return setHelping(true);
    const event = prompt;
    prompt = null; // A prompt can only be shown once.
    await event.prompt();
  };
  return (
    <>
      <button onClick={install}>
        <Download />
        <span className="word">{t('install.button')}</span>
      </button>
      {helping && (
        <Dialog icon={Download} title={t('install.title')} onClose={() => setHelping(false)}>
          <p>{{ ios: t('install.ios'), android: t('install.android'), desktop: t('install.desktop') }[device()]}</p>
          {!window.isSecureContext && <p className="quiet">{t('install.insecure')}</p>}
          <div className="buttons">
            <button className="primary" onClick={() => setHelping(false)}>
              <Check />
              {t('install.close')}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
