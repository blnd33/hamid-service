import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from './api.js';
import { t } from './i18n.js';
import { ErrorNote } from './parts.jsx';

const LONGEST_SIDE = 1400;

/** Opens any picture the browser can show. Drawings (SVG) only open as an <img>. */
async function open(file) {
  if (file.type !== 'image/svg+xml') return createImageBitmap(file);
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
  } finally {
    URL.revokeObjectURL(image.src);
  }
  return image;
}

/** Shrinks a picture to a size that loads quickly and keeps backups small. A PNG stays see-through. */
export async function drawPhoto(file, { longest = LONGEST_SIDE, type = 'image/jpeg' } = {}) {
  const image = await open(file).catch(() => {
    throw new Error(t('error.photo'));
  });
  const scale = Math.min(1, longest / Math.max(image.width, image.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
  const paint = canvas.getContext('2d');
  // JPEG has no transparency, and would turn it black.
  if (type === 'image/jpeg') {
    paint.fillStyle = '#fff';
    paint.fillRect(0, 0, canvas.width, canvas.height);
  }
  paint.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((done) => canvas.toBlob(done, type, 0.82));
}

export function Photos({ product, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async (work) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      onChange();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const add = (e) => {
    const [file] = e.target.files;
    e.target.value = '';
    if (file) run(async () => api(`/products/${product.id}/photos`, { method: 'POST', body: await drawPhoto(file) }));
  };
  return (
    <section>
      <h2>
        <Camera />
        {t('product.photos')}
      </h2>
      <ErrorNote>{error}</ErrorNote>
      <ul className="photos">
        {product.photos.map((id, i) => (
          <li key={id}>
            <a href={`/api/photos/${id}`} target="_blank" rel="noreferrer">
              <img src={`/api/photos/${id}`} alt={t('product.photo', { n: i + 1 })} />
            </a>
            <button aria-label={t('product.removePhoto')} title={t('product.removePhoto')} disabled={busy} onClick={() => run(() => api(`/photos/${id}`, { method: 'DELETE' }))}>
              <Trash2 />
            </button>
          </li>
        ))}
        {product.photos.length < 4 && (
          <li>
            <label className="add-photo">
              <ImagePlus />
              {t('product.addPhoto')}
              <input type="file" accept="image/*" disabled={busy} onChange={add} />
            </label>
          </li>
        )}
      </ul>
    </section>
  );
}
