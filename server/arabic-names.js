// Arabic names people type for car models saved in English. Keys are lower case without spaces or hyphens.
// Brands are in locales/brands.js.
const MODELS = {
  camry: 'كامري', corolla: 'كورولا', yaris: 'يارس ياريس', avalon: 'افالون', hilux: 'هايلكس هايلوكس', prado: 'برادو',
  landcruiser: 'لاند كروزر لاندكروزر', fortuner: 'فورتشنر', rav4: 'راف راف4', highlander: 'هايلاندر', prius: 'بريوس', crown: 'كراون',
  elantra: 'النترا', sonata: 'سوناتا', accent: 'اكسنت', tucson: 'توسان', santafe: 'سنتافي سانتافي', azera: 'ازيرا', creta: 'كريتا',
  sportage: 'سبورتاج', cerato: 'سيراتو', sorento: 'سورينتو', rio: 'ريو', optima: 'اوبتيما', picanto: 'بيكانتو', cadenza: 'كادينزا',
  patrol: 'باترول', sunny: 'صني', altima: 'التيما', maxima: 'ماكسيما', sentra: 'سنترا', xtrail: 'اكستريل اكس تريل', pathfinder: 'باثفايندر',
  civic: 'سيفيك', accord: 'اكورد', pilot: 'بايلوت', malibu: 'ماليبو', tahoe: 'تاهو', cruze: 'كروز', impala: 'امبالا', captiva: 'كابتيفا',
  camaro: 'كمارو', silverado: 'سلفرادو', explorer: 'اكسبلورر', edge: 'ايدج', fusion: 'فيوجن', mustang: 'موستنج', charger: 'تشارجر جارجر',
  challenger: 'تشالنجر جالنجر', durango: 'دورانجو', wrangler: 'رانجلر', grandcherokee: 'جراند شيروكي', lancer: 'لانسر', pajero: 'باجيرو',
};

/** What people call a model in Arabic, or nothing if it is not known. */
export const arabicNames = (model) => {
  const key = model.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  return Object.hasOwn(MODELS, key) ? MODELS[key] : '';
};
