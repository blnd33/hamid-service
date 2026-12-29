import { findBrand } from '../locales/brands.js';
import { normalize } from '../locales/normalize.js';
import { MODELS } from './arabic-names.js';

const POSITION = {
  front: 'front امامي اماميه الامامي الاماميه',
  rear: 'rear back خلفي خلفيه الخلفي الخلفيه',
};
const ANY_WINDOW = 'window windshield windscreen glass زجاج زجاجه الزجاج جام جامه الجام نافذه';

const squash = (text) => text.replace(/[^\p{L}\p{N}]/gu, '');

/** Every word that should find a product. Squashed copies let CRV find CR-V. */
export function searchWords(code, brand, model, year, position, variant) {
  const known = findBrand(brand);
  const otherNames = [known?.en, known?.ar, ...(known?.also ?? []), MODELS[squash(model.toLowerCase())]];
  return normalize([code, brand, model, year, variant, squash(code), squash(model), ...otherNames, POSITION[position], ANY_WINDOW].join(' '));
}
