import { Camera, Car, ImagePlus, Lock, Pencil, Plus, Search, Tag, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BRANDS, findBrand } from '../locales/brands.js';
import { normalize } from '../locales/normalize.js';
import { api, useLoad, useSubmit } from './api.js';
import { language, t } from './i18n.js';
import { BrandLogo, Dialog, Empty, ErrorNote, Field, FormButtons, brandName } from './parts.jsx';
import { shrink } from './photos.jsx';
import { notify } from './toasts.jsx';

const sameBrand = (a, b) => (findBrand(a)?.key ?? normalize(a.trim())) === (findBrand(b)?.key ?? normalize(b.trim()));
const photoOf = (car) => (car.photo ? `/api/cars/${car.id}/photo?n=${car.photo}` : null);

/** The car's photo, or a drawn car when it has none. */
const CarPhoto = ({ src }) => <span className={src ? 'car-photo' : 'car-photo none'}>{src ? <img src={src} alt="" loading="lazy" /> : <Car />}</span>;

/** Type a brand in either language, or tap its logo. */
export function BrandPicker({ value, onChange }) {
  const chosen = findBrand(value);
  const typed = normalize(value.trim());
  const matches = chosen ? [chosen] : BRANDS.filter((b) => [b.en, b.ar, ...b.also].some((name) => normalize(name).startsWith(typed)));
  return (
    <>
      <Field icon={Tag} label={t('product.brand')} hint={chosen ? null : t('product.brandHint')}>
        <input required maxLength={80} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
      </Field>
      {matches.length > 0 && (
        <ul className="picker" aria-label={t('product.brand')}>
          {matches.map((b) => (
            <li key={b.key}>
              <button type="button" aria-pressed={b === chosen} onClick={() => onChange(b === chosen ? '' : b[language()])}>
                <BrandLogo brand={b.en} />
                {b[language()]}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The cars of one brand, with their photos. Typing in either language narrows them; any other name is allowed too. */
export function CarPicker({ cars, brand, value, onChange, onAdd }) {
  const ofBrand = brand.trim() ? cars.filter((c) => sameBrand(c.brand, brand)) : [];
  const typed = normalize(value.trim());
  const chosen = ofBrand.find((c) => normalize(c.model) === typed);
  const matches = chosen ? [chosen] : ofBrand.filter((c) => normalize(`${c.model} ${c.also}`).includes(typed));
  return (
    <>
      <Field icon={Car} label={t('product.model')} hint={!chosen && matches.length ? t('car.pick') : null}>
        <input required maxLength={80} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
      </Field>
      {brand.trim() && (
        <ul className="picker cars-to-pick" aria-label={t('product.model')}>
          {!chosen && (
            <li>
              <button type="button" className="add" onClick={onAdd}>
                <span className="car-photo none">
                  <ImagePlus />
                </span>
                {t('car.add')}
              </button>
            </li>
          )}
          {matches.map((c) => (
            <li key={c.model}>
              <button type="button" aria-pressed={c === chosen} onClick={() => onChange(c === chosen ? '' : c.model)}>
                <CarPhoto src={photoOf(c)} />
                <bdi>{c.model}</bdi>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Adds a car, or changes one. A car that windows use keeps its name, so only its photo can change. */
export function CarDialog({ car, onClose, onDone }) {
  const [saved, setSaved] = useState(car);
  const [brand, setBrand] = useState(car.windows ? car.brand : brandName(car.brand));
  const [model, setModel] = useState(car.model);
  const [photo, setPhoto] = useState(null);
  const [removing, setRemoving] = useState(false);
  const isNew = !car.id && !car.windows;
  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);

  const [photoError, setPhotoError] = useState(null);
  const pick = async (e) => {
    const [file] = e.target.files;
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    try {
      const small = await shrink(file, 640);
      setPhoto({ small, url: URL.createObjectURL(small) });
    } catch (error) {
      setPhotoError(error.message);
    }
  };
  const { submit, busy, error } = useSubmit(async () => {
    let result = saved;
    if (!saved.id) result = await api('/cars', { method: 'POST', body: { brand, model } });
    else if (!car.windows) result = await api(`/cars/${saved.id}`, { method: 'PUT', body: { brand, model } });
    // Remembered, so trying again after a failed photo does not add the car twice.
    setSaved(result);
    if (photo) result = await api(`/cars/${result.id}/photo`, { method: 'PUT', body: photo.small });
    notify({ icon: Car, title: t('car.saved'), text: `${brandName(result.brand)} ${result.model}` });
    onDone(result);
  });
  const remove = useSubmit(async () => {
    await api(`/cars/${car.id}`, { method: 'DELETE' });
    notify({ icon: Trash2, title: t('car.removed'), text: `${brandName(car.brand)} ${car.model}` });
    onDone(null);
  });
  const src = photo?.url ?? photoOf(saved);
  return (
    <Dialog icon={isNew ? Plus : Pencil} title={isNew ? t('car.add') : t('car.edit')} onClose={onClose}>
      <form onSubmit={submit}>
        <label className="car-upload">
          <CarPhoto src={src} />
          <span>
            <Camera />
            {src ? t('car.changePhoto') : t('product.addPhoto')}
          </span>
          <input type="file" accept="image/*" onChange={pick} />
        </label>
        <ErrorNote>{photoError}</ErrorNote>
        {car.windows ? (
          <>
            <p className="car-title">
              <BrandLogo brand={car.brand} />
              <strong>
                <bdi>
                  {brandName(car.brand)} {car.model}
                </bdi>
              </strong>
            </p>
            <p className="quiet">
              <Lock /> {t('car.locked')}
            </p>
          </>
        ) : (
          <>
            <BrandPicker value={brand} onChange={setBrand} />
            <Field icon={Car} label={t('product.model')}>
              <input required maxLength={80} autoComplete="off" value={model} onChange={(e) => setModel(e.target.value)} />
            </Field>
          </>
        )}
        <ErrorNote>{error ?? remove.error}</ErrorNote>
        {removing ? (
          <>
            <p>{t('car.removeAsk')}</p>
            <div className="buttons">
              <button type="button" className="danger" disabled={remove.busy} onClick={remove.submit}>
                <Trash2 />
                {t('car.remove')}
              </button>
              <button type="button" onClick={() => setRemoving(false)}>
                {t('form.cancel')}
              </button>
            </div>
          </>
        ) : (
          <>
            <FormButtons busy={busy} label={isNew ? t('car.add') : t('form.save')} onCancel={onClose} />
            {car.id && !car.windows && (
              <button type="button" className="quiet-button" onClick={() => setRemoving(true)}>
                <Trash2 />
                {t('car.remove')}
              </button>
            )}
          </>
        )}
      </form>
    </Dialog>
  );
}

export function Cars() {
  const { data, error, reload } = useLoad('/cars');
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState('');
  const words = normalize(query).split(' ').filter(Boolean);
  const found = data?.filter((c) => {
    const known = findBrand(c.brand);
    const names = normalize([c.brand, known?.ar, ...(known?.also ?? []), c.model, c.also].filter(Boolean).join(' '));
    return words.every((w) => names.includes(w));
  });
  const brands = [...new Set(found?.map((c) => c.brand))];
  return (
    <>
      <header className="heading">
        <h1>
          <Car />
          {t('nav.cars')}
        </h1>
        <button className="primary" onClick={() => setEditing({ id: null, brand: '', model: '', photo: null, windows: 0 })}>
          <Plus />
          {t('car.add')}
        </button>
      </header>
      <p className="intro">{t('car.intro')}</p>
      <ErrorNote>{error}</ErrorNote>
      <div className="narrow">
        <Field icon={Search} label={t('car.search')}>
          <input type="search" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
        </Field>
      </div>
      {found?.length === 0 && <Empty icon={Car}>{t('car.none')}</Empty>}
      {brands.map((brand) => (
        <section className="car-brand" key={brand}>
          <h2>
            <BrandLogo brand={brand} />
            <bdi>{brandName(brand)}</bdi>
          </h2>
          <ul className="car-grid">
            {found.filter((c) => c.brand === brand).map((c) => (
              <li key={c.model}>
                <button onClick={() => setEditing(c)}>
                  <CarPhoto src={photoOf(c)} />
                  <strong>
                    <bdi>{c.model}</bdi>
                  </strong>
                  <span className="quiet">{c.windows ? t('windows', { count: c.windows }) : t('car.noWindows')}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {editing && (
        <CarDialog
          car={editing}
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
