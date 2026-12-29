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
alfaromeo,Alfa Romeo,الفا روميو`;
const WITHOUT_LOGO = `
chery,Chery,شيري
changan,Changan,شانجان
haval,Haval,هافال
jac,JAC,جاك
ssangyong,SsangYong,سانج يونج
daewoo,Daewoo,دايو`;

const read = (list, logo) =>
  list.trim().split('\n').map((line) => {
    const [key, en, ar, also = ''] = line.split(',');
    return { key, en, ar, also: also ? also.split('|') : [], logo };
  });

export const BRANDS = [...read(WITH_LOGO, true), ...read(WITHOUT_LOGO, false)];

const squash = (name) => normalize(name).replace(/[^\p{L}\p{N}]/gu, '');
const byName = new Map(BRANDS.flatMap((brand) => [brand.en, brand.ar, ...brand.also].map((name) => [squash(name), brand])));

/** The known brand a name refers to, in either language. */
export const findBrand = (name) => byName.get(squash(name));
