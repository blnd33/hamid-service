import { ImagePlus, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { normalize } from '../locales/normalize.js';
import { api, useSubmit } from './api.js';
import { brandName, findBrand, loadBrands, useBrands } from './brand-store.js';
import { language, t } from './i18n.js';
import { BrandLogo, Dialog, ErrorNote, Field, FormButtons } from './parts.jsx';
import { drawPhoto } from './photos.jsx';
import { notify } from './toasts.jsx';

/** Whether any name of the brand, in either language, has a word starting with what was typed. */
const brandMatches = (brand, typed) => [brand.en, brand.ar, ...brand.also].some((name) => ` ${normalize(name)}`.includes(` ${typed}`));

/** A new brand, or a change to one. `onDone` gets the saved brand's name, or null when it was removed. */
export function BrandDialog({ brand, onClose, onDone }) {
  const [saved, setSaved] = useState(brand);
  const [name, setName] = useState(brand.name);
  const [nameAr, setNameAr] = useState(brand.nameAr);
  const [logo, setLogo] = useState(null);
  const [logoError, setLogoError] = useState(null);
  const [removing, setRemoving] = useState(false);
  useEffect(() => () => logo && URL.revokeObjectURL(logo.url), [logo]);
  const pick = async (e) => {
    const [file] = e.target.files;
    e.target.value = '';
    if (!file) return;
    setLogoError(null);
    try {
      const small = await drawPhoto(file, { longest: 320, type: 'image/png' });
      setLogo({ small, url: URL.createObjectURL(small) });
    } catch (error) {
      setLogoError(error.message);
    }
  };
  const { submit, busy, error } = useSubmit(async () => {
    const body = { name, nameAr };
    let result = await api(saved.id ? `/added-brands/${saved.id}` : '/added-brands', { method: saved.id ? 'PUT' : 'POST', body });
    // Remembered, so trying again after a failed logo does not add the brand twice.
    setSaved(result);
    if (logo) result = await api(`/added-brands/${result.id}/logo`, { method: 'PUT', body: logo.small });
    await loadBrands();
    notify({ icon: Tag, title: t('brand.saved'), text: brandName(result.name) });
    onDone(result.name);
  });
  const remove = useSubmit(async () => {
    await api(`/added-brands/${brand.id}`, { method: 'DELETE' });
    await loadBrands();
    notify({ icon: Trash2, title: t('brand.removed'), text: brand.name });
    onDone(null);
  });
  const src = logo?.url ?? (saved.logo ? findBrand(saved.name)?.logo : null);
  const fixed = brand.used || brand.builtIn;
  return (
    <Dialog icon={brand.id ? Pencil : Plus} title={brand.id ? t('brand.edit') : brand.builtIn ? t('brand.addLogo') : t('brand.add')} onClose={onClose}>
      <form onSubmit={submit}>
        <label className="car-upload logo-upload">
          <span className={src ? 'car-photo' : 'car-photo none'}>{src ? <img src={src} alt="" /> : <ImagePlus />}</span>
          <span>{src ? t('brand.changeLogo') : t('brand.chooseLogo')}</span>
          <input type="file" accept="image/*" onChange={pick} />
        </label>
        <ErrorNote>{logoError}</ErrorNote>
        <Field icon={Tag} label={t('brand.name')} hint={brand.used && !brand.builtIn ? t('brand.locked') : null}>
          <input required maxLength={80} dir="auto" autoComplete="off" readOnly={fixed} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field icon={Tag} label={t('optional', { label: t('brand.nameAr') })}>
          <input maxLength={80} dir="auto" autoComplete="off" readOnly={brand.builtIn} value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
        </Field>
        <ErrorNote>{error ?? remove.error}</ErrorNote>
        {removing ? (
          <>
            <p>{brand.builtIn ? t('brand.removeLogoAsk') : t('brand.removeAsk')}</p>
            <div className="buttons">
              <button type="button" className="danger" disabled={remove.busy} onClick={remove.submit}>
                <Trash2 />
                {brand.builtIn ? t('brand.removeLogo') : t('brand.remove')}
              </button>
              <button type="button" onClick={() => setRemoving(false)}>
                {t('form.cancel')}
              </button>
            </div>
          </>
        ) : (
          <>
            <FormButtons busy={busy || (brand.builtIn && !logo)} label={brand.id || brand.builtIn ? t('form.save') : t('brand.add')} onCancel={onClose} />
            {brand.id && (brand.builtIn || !brand.used) && (
              <button type="button" className="quiet-button" onClick={() => setRemoving(true)}>
                <Trash2 />
                {brand.builtIn ? t('brand.removeLogo') : t('brand.remove')}
              </button>
            )}
          </>
        )}
      </form>
    </Dialog>
  );
}

const AddTile = ({ onClick }) => (
  <li>
    <button type="button" className="add" onClick={onClick}>
      <span className="logo">
        <ImagePlus />
      </span>
      {t('brand.add')}
    </button>
  </li>
);

const NEW_BRAND = { id: null, name: '', nameAr: '', logo: null, used: false, builtIn: false };

/** Type a brand in either language, or tap its logo. A brand that is missing can be added here. */
export function BrandPicker({ value, onChange }) {
  const { list } = useBrands();
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    // Another device may have added some. The ones already here do until then.
    loadBrands().catch(() => {});
  }, []);
  const chosen = findBrand(value);
  const typed = normalize(value.trim());
  const matches = chosen ? [chosen] : list.filter((b) => brandMatches(b, typed));
  return (
    <>
      <Field icon={Tag} label={t('product.brand')} hint={chosen ? null : t('product.brandHint')}>
        <input required maxLength={80} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
      </Field>
      <ul className="picker" aria-label={t('product.brand')}>
        {!chosen && <AddTile onClick={() => setAdding(true)} />}
        {matches.map((b) => (
          <li key={b.key}>
            <button type="button" aria-pressed={b === chosen} onClick={() => onChange(b === chosen ? '' : b[language()])}>
              <BrandLogo brand={b.en} />
              {b[language()]}
            </button>
          </li>
        ))}
      </ul>
      {adding && (
        <BrandDialog
          brand={{ ...NEW_BRAND, ...(/[\u0600-\u06ff]/.test(value) ? { nameAr: value.trim() } : { name: value.trim() }) }}
          onClose={() => setAdding(false)}
          onDone={(name) => {
            setAdding(false);
            onChange(brandName(name));
          }}
        />
      )}
    </>
  );
}

/** Every brand. The shop's own ones, and built-in ones that came without a logo, can be changed. */
export function BrandList({ query }) {
  const { list, added } = useBrands();
  const [editing, setEditing] = useState(null);
  const typed = normalize(query.trim());
  const found = list.filter((b) => brandMatches(b, typed));
  const openFor = (b) => {
    const own = added.find((a) => a.name === b.en);
    const builtIn = !b.key.startsWith('added-');
    if (own) return () => setEditing({ ...own, builtIn });
    return b.logo ? null : () => setEditing({ ...NEW_BRAND, name: b.en, nameAr: b.ar, builtIn });
  };
  return (
    <>
      <ul className="brand-grid">
        <AddTile onClick={() => setEditing(NEW_BRAND)} />
        {found.map((b) => {
          const open = openFor(b);
          const inside = (
            <>
              <BrandLogo brand={b.en} />
              <bdi>{b[language()]}</bdi>
              {open && (
                <span className="quiet">
                  {b.logo ? <Pencil /> : <ImagePlus />} {b.logo ? t('brand.change') : t('brand.addLogo')}
                </span>
              )}
            </>
          );
          return <li key={b.key}>{open ? <button onClick={open}>{inside}</button> : <div>{inside}</div>}</li>;
        })}
      </ul>
      {editing && <BrandDialog brand={editing} onClose={() => setEditing(null)} onDone={() => setEditing(null)} />}
    </>
  );
}
