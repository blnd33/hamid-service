import { normalize } from './normalize.js';

// key, English name, Arabic name, other spellings people type (separated by |).
// A brand with a logo has web/public/brands/<key>.webp.
const WITH_LOGO = `
toyota,Toyota,تويوتا
hyundai,Hyundai,هيونداي,هونداي
kia,Kia,كيا
nissan,Nissan,نيسان
honda,Honda,هوندا
chevrolet,Chevrolet,شيفروليه,شفروليت|شيفروليت|شوفرليت
ford,Ford,فورد
mercedes,Mercedes,مرسيدس,مارسيدس|mercedes benz|مرسيدس بنز
bmw,BMW,بي ام دبليو
lexus,Lexus,لكزس
gmc,GMC,جي ام سي,جمس
dodge,Dodge,دودج,دوج
jeep,Jeep,جيب
mitsubishi,Mitsubishi,ميتسوبيشي,متسوبيشي
mazda,Mazda,مازدا
volkswagen,Volkswagen,فولكس واجن,فولكسفاغن|vw
audi,Audi,اودي
infiniti,Infiniti,انفينيتي,انفنتي
suzuki,Suzuki,سوزوكي
landrover,Land Rover,لاند روفر,range rover|رنج روفر|رينج روفر
genesis,Genesis,جينيسيس,جنسس
subaru,Subaru,سوبارو
isuzu,Isuzu,ايسوزو
daihatsu,Daihatsu,دايهاتسو
cadillac,Cadillac,كاديلاك
chrysler,Chrysler,كرايسلر
lincoln,Lincoln,لينكولن
ram,RAM,رام
buick,Buick,بيوك
acura,Acura,اكورا
tesla,Tesla,تسلا,تيسلا
byd,BYD,بي واي دي
mg,MG,ام جي
geely,Geely,جيلي
jetour,Jetour,جيتور
porsche,Porsche,بورش
volvo,Volvo,فولفو
jaguar,Jaguar,جاكوار,جاغوار
mini,Mini,ميني
bentley,Bentley,بنتلي
opel,Opel,اوبل
skoda,Skoda,سكودا
seat,SEAT,سيات
dacia,Dacia,داسيا
peugeot,Peugeot,بيجو
renault,Renault,رينو
citroen,Citroën,ستروين,سيتروين|citroen
fiat,Fiat,فيات
alfaromeo,Alfa Romeo,الفا روميو
chery,Chery,شيري,جيري
changan,Changan,شانجان,جانجان
haval,Haval,هافال
greatwall,Great Wall,جريت وول,غريت وول|gwm
jac,JAC,جاك
omoda,Omoda,اومودا
jaecoo,Jaecoo,جايكو
hongqi,Hongqi,هونشي,هونغشي|هونجي
dongfeng,Dongfeng,دونغ فينغ,دونج فينج
dfsk,DFSK,دي اف اس كي
faw,FAW,فاو
baic,BAIC,بايك
baw,BAW,بي ايه دبليو
brilliance,Brilliance,بريليانس
zotye,Zotye,زوتي
maxus,Maxus,ماكسوس,ldv
swm,SWM,اس دبليو ام
seres,Seres,سيريس
aito,AITO,ايتو
aion,Aion,ايون
avatr,Avatr,افاتار
deepal,Deepal,ديبال
denza,Denza,دينزا
yangwang,Yangwang,يانج وانج,يانغ وانغ
leapmotor,Leapmotor,ليب موتور
nio,NIO,نيو
ora,ORA,اورا
xiaomi,Xiaomi,شاومي
xpeng,XPeng,اكس بينج,اكس بنغ
zeekr,Zeekr,زيكر
ssangyong,SsangYong,سانج يونج,سانغ يونغ|kgm|kg mobility
daewoo,Daewoo,دايو
datsun,Datsun,داتسون
scion,Scion,سيون
hummer,Hummer,هامر,همر
pontiac,Pontiac,بونتياك
mercury,Mercury,ميركوري
oldsmobile,Oldsmobile,اولدزموبيل
plymouth,Plymouth,بليموث
saturn,Saturn,ساتورن
rivian,Rivian,ريفيان
lucid,Lucid,لوسيد
fisker,Fisker,فيسكر
ferrari,Ferrari,فيراري
lamborghini,Lamborghini,لامبورغيني,لامبورجيني
maserati,Maserati,مازيراتي,مازراتي
rollsroyce,Rolls-Royce,رولز رويس
astonmartin,Aston Martin,استون مارتن
mclaren,McLaren,مكلارين,ماكلارين
bugatti,Bugatti,بوغاتي,بوجاتي
pagani,Pagani,باغاني,باجاني
koenigsegg,Koenigsegg,كوينيجسيج,كونيجسيج
lotus,Lotus,لوتس
maybach,Maybach,مايباخ
polestar,Polestar,بولستار
alpina,Alpina,البينا
abarth,Abarth,ابارث
alpine,Alpine,البين
cupra,Cupra,كوبرا
ds,DS,دي اس,ds automobiles
smart,Smart,سمارت
saab,Saab,ساب
rover,Rover,روفر
lancia,Lancia,لانسيا
vauxhall,Vauxhall,فوكسهول
ineos,INEOS,اينيوس
lada,Lada,لادا
gaz,GAZ,غاز
uaz,UAZ,واز
togg,Togg,توغ
tata,Tata,تاتا
mahindra,Mahindra,ماهيندرا
maruti,Maruti,ماروتي,maruti suzuki
proton,Proton,بروتون
perodua,Perodua,بيرودوا
vinfast,VinFast,فين فاست
holden,Holden,هولدن
scania,Scania,سكانيا
man,MAN,مان
iveco,Iveco,ايفيكو
daf,DAF,داف
tatra,Tatra,تاترا`;
const WITHOUT_LOGO = `
gac,GAC,جي ايه سي,gac motor|trumpchi
exeed,Exeed,اكسيد
tank,Tank,تانك
bestune,Bestune,بيستون
soueast,Soueast,سويست,ساوايست
wuling,Wuling,وولينج,وولينغ
foton,Foton,فوتون
saipa,Saipa,سايبا
irankhodro,Iran Khodro,ايران خودرو,ikco|peykan|بيكان
hino,Hino,هينو
freightliner,Freightliner,فريتلاينر,فرايتلاينر
kamaz,Kamaz,كاماز`;

const read = (list, logo) =>
  list.trim().split('\n').map((line) => {
    const [key, en, ar, also = ''] = line.split(',');
    return { key, en, ar, also: also ? also.split('|') : [], logo: logo ? `/brands/${key}.webp` : null };
  });

export const BRANDS = [...read(WITH_LOGO, true), ...read(WITHOUT_LOGO, false)];

/** A name without its spaces, accents and capitals, for comparing. */
export const brandKey = (name) => normalize(name).replace(/[^\p{L}\p{N}]/gu, '');
const byNames = (brands) => new Map(brands.flatMap((brand) => [brand.en, brand.ar, ...brand.also].map((name) => [brandKey(name), brand])));
const builtIn = byNames(BRANDS);

/** The built-in brand a name refers to, in either language. */
export const findBrand = (name) => builtIn.get(brandKey(name));

/** All brands, starting with those added in the shop. `find` works like findBrand. */
export function withAdded(added) {
  const own = added.map(({ id, name, nameAr, logo }) => {
    const known = findBrand(name);
    return { key: known?.key ?? `added-${id}`, en: name, ar: nameAr || name, also: known?.also ?? [], logo: logo && `/api/added-brands/${id}/logo?n=${logo}` };
  });
  const list = [...own, ...BRANDS.filter((b) => !own.some((o) => o.key === b.key))];
  const names = byNames(list);
  return { list, find: (name) => names.get(brandKey(name)) };
}
