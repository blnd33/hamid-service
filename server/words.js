import { findBrand } from '../locales/brands.js';
import { normalize } from '../locales/normalize.js';
import { arabicNames } from './arabic-names.js';
import { CORNERS, FEATURES, POSITIONS, TINTS } from '../locales/glass.js';

const ANY_WINDOW = 'window glass زجاج زجاجه الزجاج جام جامه الجام نافذه';

const squash = (text) => text.replace(/[^\p{L}\p{N}]/gu, '');

/** Every word that should find a window for one car. Squashed copies let CRV find CR-V. */
export function searchWords(code, brand, model, year, yearTo, position, corner, variant, tint, features, brandAr) {
  const known = findBrand(brand);
  const otherNames = [brandAr, known?.en, known?.ar, ...(known?.also ?? []), arabicNames(model)];
  const years = Array.from({ length: yearTo - year + 1 }, (_, i) => year + i);
  const details = [POSITIONS[position], CORNERS[corner], TINTS[tint], ...features.split(' ').map((f) => FEATURES[f])];
  // "windshield" also finds rear glass, as people say "back windshield".
  const shield = position === 'rear' ? 'windshield windscreen' : '';
  return normalize([code, brand, model, ...years, variant, squash(code), squash(model), ...otherNames, ...details, shield, ANY_WINDOW].filter(Boolean).join(' '));
}
