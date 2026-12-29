import { BRANDS, MODELS } from './arabic-names.js';

const POSITION = {
  front: 'front امامي اماميه الامامي الاماميه',
  rear: 'rear back خلفي خلفيه الخلفي الخلفيه',
};
const ANY_WINDOW = 'window windshield windscreen glass زجاج زجاجه الزجاج جام جامه الجام نافذه';

/** Spells text one way, so أمامي finds امامي and ٢٠٢٠ finds 2020. */
export function normalize(text) {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660)
    .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x06f0)
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىی]/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/ة/g, 'ه');
}

const squash = (text) => text.replace(/[^\p{L}\p{N}]/gu, '');

/** Every word that should find a product. Squashed copies let CRV find CR-V. */
export function searchWords(code, brand, model, year, position, variant) {
  const arabic = [BRANDS[squash(brand.toLowerCase())], MODELS[squash(model.toLowerCase())]];
  return normalize([code, brand, model, year, variant, squash(code), squash(model), ...arabic, POSITION[position], ANY_WINDOW].join(' '));
}
