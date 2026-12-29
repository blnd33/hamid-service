import { useSyncExternalStore } from 'react';
import { withAdded } from '../locales/brands.js';
import { api } from './api.js';
import { language } from './i18n.js';

// The brands this shop knows: the built-in ones and those added here. Kept in one place because
// almost every page shows a brand's logo and name.

let state = { added: [], ...withAdded([]) };
const watchers = new Set();
const watch = (tell) => {
  watchers.add(tell);
  return () => watchers.delete(tell);
};

export function setBrands(added) {
  if (JSON.stringify(added) === JSON.stringify(state.added)) return;
  state = { added, ...withAdded(added) };
  for (const tell of watchers) tell();
}
export const loadBrands = async () => setBrands(await api('/added-brands'));

/** `list` is every brand and `added` the shop's own. Whatever uses this is drawn again when they change. */
export const useBrands = () => useSyncExternalStore(watch, () => state);

/** The brand a name refers to, in either language. */
export const findBrand = (name) => state.find(name);
export const brandName = (brand) => findBrand(brand)?.[language()] ?? brand;
