import type {
  AegeanCity,
  AnalyzedListing,
  ListingInput,
  PlatformId,
  PlatformSearchLink,
  RadarPreferences,
  ScoreBreakdown,
  ScoreWeights,
} from '../types/radar.ts';

export const AEGEAN_CITIES: AegeanCity[] = [
  'İzmir',
  'Manisa',
  'Aydın',
  'Denizli',
  'Balıkesir',
];

export const DEFAULT_WEIGHTS: ScoreWeights = {
  price: 30,
  damage: 25,
  mileage: 20,
  expense: 15,
  distance: 10,
};

export const DEFAULT_PREFERENCES: RadarPreferences = {
  baseCity: 'İzmir',
  targetCities: ['İzmir', 'Manisa', 'Aydın', 'Denizli', 'Balıkesir'],
  minPrice: 250000,
  maxPrice: 550000,
  maxDaysOld: 3,
  excludeHeavyDamage: true,
  targetProfitTry: 45000,
  prepCostTry: 7500,
  weights: { ...DEFAULT_WEIGHTS },
};

const CITY_COORDS: Record<string, { lat: number; lon: number }> = {
  izmir: { lat: 38.4237, lon: 27.1428 },
  bornova: { lat: 38.4697, lon: 27.214 },
  karsiyaka: { lat: 38.4602, lon: 27.11 },
  buca: { lat: 38.3887, lon: 27.1755 },
  cigli: { lat: 38.496, lon: 27.06 },
  torbali: { lat: 38.1578, lon: 27.362 },
  menemen: { lat: 38.6064, lon: 27.0715 },
  bergama: { lat: 39.121, lon: 27.179 },
  odemis: { lat: 38.229, lon: 27.971 },
  cesme: { lat: 38.323, lon: 26.303 },
  urla: { lat: 38.322, lon: 26.765 },
  manisa: { lat: 38.6191, lon: 27.4289 },
  yunusemre: { lat: 38.622, lon: 27.386 },
  sehzadeler: { lat: 38.613, lon: 27.43 },
  turgutlu: { lat: 38.495, lon: 27.702 },
  salihli: { lat: 38.483, lon: 28.138 },
  akhisar: { lat: 38.918, lon: 27.836 },
  soma: { lat: 39.188, lon: 27.609 },
  aydin: { lat: 37.856, lon: 27.8416 },
  efeler: { lat: 37.849, lon: 27.845 },
  kusadasi: { lat: 37.857, lon: 27.261 },
  nazilli: { lat: 37.912, lon: 28.32 },
  soke: { lat: 37.752, lon: 27.407 },
  didim: { lat: 37.376, lon: 27.268 },
  denizli: { lat: 37.7765, lon: 29.0864 },
  pamukkale: { lat: 37.783, lon: 29.092 },
  merkezefendi: { lat: 37.771, lon: 29.075 },
  balikesir: { lat: 39.6484, lon: 27.8826 },
  altieylul: { lat: 39.64, lon: 27.88 },
  karesi: { lat: 39.655, lon: 27.886 },
  edremit: { lat: 39.596, lon: 27.024 },
  bandirma: { lat: 40.352, lon: 27.976 },
  ayvalik: { lat: 39.319, lon: 26.695 },
};

export function normalizeTurkish(input: string): string {
  return input
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a.lat)) *
      Math.cos(toRad(b.lat)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const straightKm = 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  // Approximate Aegean highway road factor
  return Math.round(straightKm * 1.22);
}

export function calculateDistanceKm(
  baseCity: string,
  targetCity: string,
  targetDistrict?: string
): number {
  const baseKey = normalizeTurkish(baseCity);
  const baseCoord = CITY_COORDS[baseKey] ?? CITY_COORDS.izmir;

  const districtKey = targetDistrict ? normalizeTurkish(targetDistrict) : '';
  const cityKey = normalizeTurkish(targetCity);

  const targetCoord =
    (districtKey && CITY_COORDS[districtKey]) ||
    CITY_COORDS[cityKey] ||
    null;

  if (!targetCoord) {
    return 180;
  }

  if (cityKey === baseKey && (!districtKey || districtKey === baseKey)) {
    return 8;
  }

  return Math.max(5, haversineKm(baseCoord, targetCoord));
}

export function normalizeWeights(weights: ScoreWeights): ScoreWeights {
  const sum =
    weights.price +
    weights.damage +
    weights.mileage +
    weights.expense +
    weights.distance;
  if (sum <= 0) {
    return { ...DEFAULT_WEIGHTS };
  }
  const factor = 100 / sum;
  const p = Math.round(weights.price * factor);
  const d = Math.round(weights.damage * factor);
  const m = Math.round(weights.mileage * factor);
  const e = Math.round(weights.expense * factor);
  const dist = Math.max(0, 100 - (p + d + m + e));
  return {
    price: p,
    damage: d,
    mileage: m,
    expense: e,
    distance: dist,
  };
}

export function hasHeavyDamageSignal(text: string): boolean {
  const norm = normalizeTurkish(text);
  if (!norm) return false;

  // Strip phrases where heavy damage / pert is explicitly negated (even with intervening words like "kaydi kesinlikle yoktur", "ve pert bulunmamaktadir")
  let cleaned = norm
    .replace(
      /\b(?:agir\s*hasar(?:\s*kayd[ıi]|\s*gecmisi|\s*ve\s*pert|\s*veya\s*pert)?|pert(?:\s*kayd[ıi])?)\b[^.!?;,\n]{0,45}\b(?:yok|yoktur|bulunmamaktadir|bulunmaz|degildir|degil|olmayan|olmadigi|temiz|belirtilmedi|sorunsuz|kesinlikle\s*yok)\b/g,
      ' '
    )
    .replace(
      /\b(?:agir\s*hasarsiz|agir\s*hasar\s*kayitsiz|agir\s*hasarli\s*degil(?:dir)?|pert\s*degil(?:dir)?|hasar\s*kaydi\s*yok(?:tur)?)\b/g,
      ' '
    );

  const positiveHeavy = [
    'agir hasar',
    'pert kayit',
    'pertli',
    'cekme belgeli',
    'hurda belgeli',
    'sase islem',
    'podye islem',
    'airbag acmis',
  ];

  return positiveHeavy.some((kw) => cleaned.includes(kw));
}

export function hasSoldOrRemovedSignal(text: string): boolean {
  const norm = normalizeTurkish(text);
  if (!norm) return false;

  const soldSignals = [
    'bu ilan yayindan kaldirildi',
    'ilan yayindan kaldirildi',
    'bu ilan artik yayinda degil',
    'ilan yayinda degil',
    'ilana ulasilamiyor',
    'yayin suresi doldu',
    'satilmistir',
    'arac satildi',
    'ilan satildi',
    'satis yapildi',
    'kapora alindi',
    'rezerve edildi',
  ];

  if (soldSignals.some((kw) => norm.includes(kw))) return true;
  if (/\bsatildi\b/.test(norm) && !/\bsatilik\b/.test(norm)) return true;
  return false;
}

export function hasElectricVehicleSignal(text: string, fuelType = ''): boolean {
  const normFuel = normalizeTurkish(fuelType);
  if (normFuel === 'elektrik' || normFuel === 'elektrikli' || /\belektrik\b/.test(normFuel)) {
    return true;
  }

  const norm = normalizeTurkish(text);
  if (!norm) return false;

  const evRegexes = [
    /\belektrikli\b/,
    /\byakit[:|\s]+elektrik\b/,
    /\btam elektrik\b/,
    /%?\s*100\s*elektrik/,
    /\blityum\s*batarya\b/,
    /\bvolta\b/,
    /\bcitroen\s*ami\b/,
    /\bami\s*peps\b/,
    /\brenault\s*zoe\b/,
    /\bmegane\s*e[\s-]?tech\b/,
    /\bdacia\s*spring\b/,
    /\btogg\b/,
    /\bt10x\b/,
    /\btesla\b/,
    /\byuki\b/,
    /\barora\b/,
    /\bregal\s*raptor\b/,
    /\bstmax\b/,
    /\bskywell\b/,
    /\bleapmotor\b/,
    /\bxev\s*yoyo\b/,
    /\bbyd\b/,
    /\bseres\b/,
    /\bnissan\s*leaf\b/,
    /\bfiat\s*500e\b/,
    /\bopel\s*corsa[\s-]?e\b/,
    /\bmicrocar\b/,
    /\bmikrocar\b/,
    /\bligier\b/,
    /\baixam\b/,
    /\bev[12345]\b/,
    /\breeder\b/,
    /\breev\b/,
    /\brelive\b/,
    /\bkuba\b/,
    /\bekobis\b/,
  ];

  return evRegexes.some((rx) => rx.test(norm));
}

export function hasNonAutomobileSignal(text: string): boolean {
  const norm = normalizeTurkish(text);
  if (!norm) return false;

  const junkRegexes = [
    /\boto\s*lastik\b/,
    /\bkis\s*lastigi\b/,
    /\byaz\s*lastigi\b/,
    /\blastik\s*jant\b/,
    /\bcelik\s*jant\b/,
    /\bjant\s*takim/,
    /\byedek\s*parca\b/,
    /\bcikma\s*parca\b/,
    /\bmotor\s*blogu\b/,
    /\boto\s*teyp\b/,
    /\bportbagaj\b/,
    /\bkoltuk\s*kilifi\b/,
    /\bmotosiklet\b/,
    /\bscooter\b/,
    /\bmoped\b/,
    /\btrink\s*sat\b/,
    /\barac\s*al\s*arac\s*sat\b/,
    /\bnakit\s*arac\s*alinir\b/,
  ];

  return junkRegexes.some((rx) => rx.test(norm));
}

export const MIN_TARGET_MILEAGE_KM = 70000;
export const MIN_TARGET_MODEL_YEAR = 2000;

const OBSOLETE_DISCONTINUED_REGEXES: RegExp[] = [
  /\btofas\b/,
  /\bsahin\b/,
  /\bdogan\b/,
  /\bkartal\b/,
  /\bserce\b/,
  /\bmurat\s*(?:124|131)\b/,
  /\banadol\b/,
  /\bbroadway\b/,
  /\btoros\b/,
  /\bfairway\b/,
  /\br\s*9\b/,
  /\br\s*11\b/,
  /\br\s*12\b/,
  /\br\s*19\b/,
  /\br\s*21\b/,
  /\beuropa\b/,
  /\btempra\b/,
  /\bsiena\b/,
  /\bfiat\s*uno\b/,
  /\btaunus\b/,
  /\bescort\b/,
  /\bsierra\b/,
  /\blada\b/,
  /\bdaewoo\b/,
  /\brover\b/,
  /\bproton\b/,
  /\bfavorit\b/,
  /\bfelicia\b/,
  /\bforman\b/,
  /\bpeugeot\s*(?:106|205|306|405)\b/,
  /\bcitroen\s*(?:saxo|zx|xantia)\b/,
  /\bmercedes(?:\s*benz)?\s*190\b/,
];

const DISCONTINUED_MODEL_MAX_YEARS: Array<{ rx: RegExp; maxYear: number; label: string }> = [
  { rx: /\bfluence\b/, maxYear: 2017, label: 'Renault Fluence' },
  { rx: /\bsymbol\b/, maxYear: 2021, label: 'Renault Symbol' },
  { rx: /\blaguna\b/, maxYear: 2015, label: 'Renault Laguna' },
  { rx: /\blinea\b/, maxYear: 2018, label: 'Fiat Linea' },
  { rx: /\balbea\b/, maxYear: 2012, label: 'Fiat Albea' },
  { rx: /\bpalio\b/, maxYear: 2012, label: 'Fiat Palio' },
  { rx: /\bpunto\b/, maxYear: 2018, label: 'Fiat Punto' },
  { rx: /\bmarea\b/, maxYear: 2007, label: 'Fiat Marea' },
  { rx: /\bbrava\b/, maxYear: 2001, label: 'Fiat Brava' },
  { rx: /\bbravo\b/, maxYear: 2014, label: 'Fiat Bravo' },
  { rx: /\bgetz\b/, maxYear: 2011, label: 'Hyundai Getz' },
  { rx: /\baccent\s*era\b|\bera\b/, maxYear: 2012, label: 'Hyundai Accent Era' },
  { rx: /\badmire\b/, maxYear: 2006, label: 'Hyundai Accent Admire' },
  { rx: /\bpeugeot\s*206\b/, maxYear: 2012, label: 'Peugeot 206' },
  { rx: /\bpeugeot\s*207\b/, maxYear: 2014, label: 'Peugeot 207' },
  { rx: /\bpeugeot\s*307\b/, maxYear: 2008, label: 'Peugeot 307' },
  { rx: /\bpeugeot\s*406\b/, maxYear: 2004, label: 'Peugeot 406' },
  { rx: /\bpeugeot\s*407\b/, maxYear: 2011, label: 'Peugeot 407' },
  { rx: /\bcruze\b/, maxYear: 2015, label: 'Chevrolet Cruze' },
  { rx: /\baveo\b/, maxYear: 2015, label: 'Chevrolet Aveo' },
  { rx: /\bkalos\b/, maxYear: 2008, label: 'Chevrolet Kalos' },
  { rx: /\blacetti\b/, maxYear: 2011, label: 'Chevrolet Lacetti' },
  { rx: /\bvectra\b/, maxYear: 2009, label: 'Opel Vectra' },
  { rx: /\bford\s*fusion\b/, maxYear: 2012, label: 'Ford Fusion' },
  { rx: /\bbora\b/, maxYear: 2005, label: 'Volkswagen Bora' },
  { rx: /\bjetta\b/, maxYear: 2018, label: 'Volkswagen Jetta' },
  { rx: /\bcordoba\b/, maxYear: 2009, label: 'Seat Cordoba' },
  { rx: /\bxsara\b/, maxYear: 2006, label: 'Citroen Xsara' },
  { rx: /\bprimera\b/, maxYear: 2008, label: 'Nissan Primera' },
  { rx: /\balmera\b/, maxYear: 2006, label: 'Nissan Almera' },
  { rx: /\bmazda\s*(?:323|626)\b/, maxYear: 2003, label: 'Mazda 323/626' },
  { rx: /\bcarisma\b/, maxYear: 2004, label: 'Mitsubishi Carisma' },
  { rx: /\balfa\s*(?:145|146|147|156|159)\b/, maxYear: 2011, label: 'Alfa Romeo' },
];

export function hasLowMileageSignal(mileageKm?: number): boolean {
  if (typeof mileageKm !== 'number' || !Number.isFinite(mileageKm)) return false;
  return mileageKm > 0 && mileageKm < MIN_TARGET_MILEAGE_KM;
}

export function getDiscontinuedOrFakeYearReason(
  listing: Partial<Pick<ListingInput, 'title' | 'brandModel' | 'year' | 'price'>>
): string | null {
  const combined = normalizeTurkish(`${listing.brandModel || ''} ${listing.title || ''}`);
  const yr = typeof listing.year === 'number' && Number.isFinite(listing.year) ? listing.year : 0;
  const price = typeof listing.price === 'number' && Number.isFinite(listing.price) ? listing.price : 0;

  if (OBSOLETE_DISCONTINUED_REGEXES.some((rx) => rx.test(combined))) {
    return 'Üretimi durmuş klasik/eski model araç elendi';
  }

  if (yr > 0 && yr < MIN_TARGET_MODEL_YEAR) {
    return `${yr} model yılı çok eski (<${MIN_TARGET_MODEL_YEAR})`;
  }

  // Impossible recent model year for the 250k-550k TL budget band
  if (yr >= 2024 && price > 0 && price <= 650000) {
    return `${yr} model yılı bu fiyat bandında gerçekçi değil (hatalı yıl girişi)`;
  }

  // Explicit older year inside title contradicting a newer claimed year (e.g. "2004 model ... | 2026")
  if (yr >= 2022) {
    const titleYears = Array.from(
      `${listing.title || ''} ${listing.brandModel || ''}`.matchAll(/\b(19[7-9]\d|20[0-1]\d|202[0-2])\b/g)
    ).map((m) => parseInt(m[1], 10));
    if (titleYears.some((ty) => yr - ty >= 4)) {
      return 'Başlıktaki model yılı ile seçilen yıl uyuşmuyor (hatalı yıl girişi)';
    }
  }

  // Claimed year newer than real production end year of discontinued models
  if (yr > 0) {
    for (const rule of DISCONTINUED_MODEL_MAX_YEARS) {
      if (rule.rx.test(combined) && yr > rule.maxYear) {
        return `${rule.label} üretimi ${rule.maxYear} yılında durdu (${yr} geçersiz)`;
      }
    }
  }

  return null;
}

export function isExcludedNonTargetVehicle(
  listing: Partial<
    Pick<
      ListingInput,
      'platform' | 'title' | 'brandModel' | 'fuelType' | 'damageSummary' | 'verdict' | 'mileageKm' | 'year' | 'price'
    >
  >
): boolean {
  if (listing.platform === 'letgo') return true;
  const combined = `${listing.title || ''} ${listing.brandModel || ''} ${listing.damageSummary || ''} ${listing.verdict || ''}`;
  if (
    hasElectricVehicleSignal(combined, listing.fuelType || '') ||
    hasNonAutomobileSignal(combined)
  ) {
    return true;
  }
  if (hasLowMileageSignal(listing.mileageKm)) {
    return true;
  }
  if (getDiscontinuedOrFakeYearReason(listing)) {
    return true;
  }
  return false;
}

export function scoreListing(
  input: ListingInput,
  prefs: RadarPreferences,
  currentYear = 2026
): { distanceKm: number; breakdown: ScoreBreakdown } {
  const w = normalizeWeights(prefs.weights);
  const distanceKm = calculateDistanceKm(prefs.baseCity, input.city, input.district);
  const netCost = Math.max(0, input.price) + Math.max(0, input.estimatedExpense);

  const marketValue =
    input.estimatedMarketValue > 0 ? input.estimatedMarketValue : input.price;
  const marketDiffPercent =
    marketValue > 0
      ? Math.round(((marketValue - netCost) / marketValue) * 1000) / 10
      : 0;

  // 1. Price / Market Value Score (default 30)
  // Fair price (netCost == marketValue) => 65% of max; 15%+ below market => 100%; 15%+ above => drops toward 10%
  const priceRatio = 0.65 + (marketDiffPercent / 15) * 0.35;
  const clampedPriceRatio = Math.max(0.08, Math.min(1, priceRatio));
  const priceScore = Math.round(clampedPriceRatio * w.price * 10) / 10;

  // 2. Damage & Tramer Score (default 25)
  const heavyDetected =
    input.heavyDamage || hasHeavyDamageSignal(`${input.title} ${input.damageSummary}`);

  let damageRatio = 1;
  if (heavyDetected) {
    damageRatio = 0.05;
  } else {
    const tramerPenalty = Math.min(0.42, (Math.max(0, input.tramerAmount) / 60000) * 0.35);
    const replacedPenalty = Math.min(0.35, Math.max(0, input.replacedPartsCount) * 0.085);
    const paintedPenalty = Math.min(0.24, Math.max(0, input.paintedPartsCount) * 0.035);
    damageRatio = Math.max(0.15, 1 - tramerPenalty - replacedPenalty - paintedPenalty);
  }
  const damageScore = Math.round(damageRatio * w.damage * 10) / 10;

  // 3. Mileage & Age Score (default 20)
  const vehicleAge = Math.max(1, currentYear - input.year);
  const annualKm = Math.max(0, input.mileageKm) / vehicleAge;
  // Benchmark: <=12k km/yr is great, 15k normal, 24k+ heavy; absolute km > 280k penalized
  let mileageRatio = 1;
  if (annualKm > 12000) {
    mileageRatio -= Math.min(0.45, ((annualKm - 12000) / 16000) * 0.45);
  }
  if (input.mileageKm > 180000) {
    mileageRatio -= Math.min(0.4, ((input.mileageKm - 180000) / 180000) * 0.4);
  }
  mileageRatio = Math.max(0.12, mileageRatio);
  const mileageScore = Math.round(mileageRatio * w.mileage * 10) / 10;

  // 4. Upcoming Expense Score (default 15)
  // 0 TL expense => 1.0, 25k TL => ~0.55, 60k+ => 0.1
  const expenseRatio = Math.max(
    0.1,
    1 - Math.min(0.9, Math.max(0, input.estimatedExpense) / 55000)
  );
  const expenseScore = Math.round(expenseRatio * w.expense * 10) / 10;

  // 5. Distance Score (default 10)
  // <= 30 km => 1.0, 100 km => ~0.78, 250 km => ~0.35
  const distanceRatio = Math.max(
    0.15,
    1 - Math.min(0.85, Math.max(0, distanceKm - 15) / 280)
  );
  const distanceScore = Math.round(distanceRatio * w.distance * 10) / 10;

  // Eligibility checks against user constraints
  const eligibilityNotes: string[] = [];
  const normTargets = prefs.targetCities.map((c) => normalizeTurkish(c));
  const cityMatch = normTargets.includes(normalizeTurkish(input.city));
  if (!cityMatch) {
    eligibilityNotes.push(`Şehir dışı (${input.city})`);
  }
  if (input.price < prefs.minPrice || input.price > prefs.maxPrice) {
    eligibilityNotes.push(
      `Bütçe dışı (${input.price.toLocaleString('tr-TR')} TL)`
    );
  }
  if (input.daysAgo > prefs.maxDaysOld) {
    eligibilityNotes.push(`${input.daysAgo} günlük ilan (>${prefs.maxDaysOld} gün)`);
  }
  if (prefs.excludeHeavyDamage && heavyDetected) {
    eligibilityNotes.push('Ağır hasar / pert riski tespit edildi');
  }
  const evDetected = hasElectricVehicleSignal(
    `${input.title} ${input.brandModel} ${input.damageSummary}`,
    input.fuelType
  );
  if (evDetected) {
    eligibilityNotes.push('Elektrikli araç kapsam dışı');
  }
  const nonCarDetected = hasNonAutomobileSignal(
    `${input.title} ${input.brandModel} ${input.damageSummary}`
  );
  if (nonCarDetected) {
    eligibilityNotes.push('Otomobil dışı ilan (lastik/parça/motosiklet)');
  }
  const lowMileageDetected = hasLowMileageSignal(input.mileageKm);
  if (lowMileageDetected) {
    eligibilityNotes.push(
      `Düşük/gerçek dışı KM (${input.mileageKm.toLocaleString('tr-TR')} km < 70.000 km)`
    );
  }
  const fakeOrDiscontinuedReason = getDiscontinuedOrFakeYearReason(input);
  if (fakeOrDiscontinuedReason) {
    eligibilityNotes.push(fakeOrDiscontinuedReason);
  }

  let rawTotal =
    priceScore + damageScore + mileageScore + expenseScore + distanceScore;

  let disqualifiedReason: string | null = null;
  if (evDetected) {
    disqualifiedReason = 'Elektrikli araç olduğu için otomatik elendi';
    rawTotal = Math.min(rawTotal, 15);
  } else if (nonCarDetected) {
    disqualifiedReason = 'Otomobil dışı ilan olduğu için otomatik elendi';
    rawTotal = Math.min(rawTotal, 12);
  } else if (fakeOrDiscontinuedReason) {
    disqualifiedReason = fakeOrDiscontinuedReason;
    rawTotal = Math.min(rawTotal, 15);
  } else if (lowMileageDetected) {
    disqualifiedReason = `70.000 km altı araç kapsam dışı (${input.mileageKm.toLocaleString('tr-TR')} km)`;
    rawTotal = Math.min(rawTotal, 18);
  } else if (prefs.excludeHeavyDamage && heavyDetected) {
    disqualifiedReason = 'Ağır hasar veya kritik şase/pert kaydı nedeniyle elendi';
    rawTotal = Math.min(rawTotal, 28);
  }

  const total = Math.max(0, Math.min(100, Math.round(rawTotal)));
  const eligible =
    cityMatch &&
    !evDetected &&
    !nonCarDetected &&
    !lowMileageDetected &&
    !fakeOrDiscontinuedReason &&
    input.price >= prefs.minPrice &&
    input.price <= prefs.maxPrice &&
    input.daysAgo <= prefs.maxDaysOld &&
    (!prefs.excludeHeavyDamage || !heavyDetected);

  return {
    distanceKm,
    breakdown: {
      priceScore,
      priceMax: w.price,
      damageScore,
      damageMax: w.damage,
      mileageScore,
      mileageMax: w.mileage,
      expenseScore,
      expenseMax: w.expense,
      distanceScore,
      distanceMax: w.distance,
      total,
      netCost,
      marketDiffPercent,
      disqualifiedReason,
      eligible,
      eligibilityNotes,
    },
  };
}

export function detectPlatformFromInput(urlOrText: string): PlatformId {
  const lower = urlOrText.toLocaleLowerCase('tr-TR');
  if (lower.includes('sahibinden.com') || lower.includes('shbd.io')) {
    return 'sahibinden';
  }
  if (lower.includes('arabam.com')) {
    return 'arabam';
  }
  if (lower.includes('letgo.com') || lower.includes('letgo')) {
    return 'letgo';
  }
  return 'manuel';
}

export function parseListingHeuristic(
  rawText: string,
  sourceUrl = ''
): Partial<ListingInput> {
  const platform = detectPlatformFromInput(`${sourceUrl} ${rawText}`);
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Extract price (e.g. 435.000 TL, 1.200.000 TL, 435000 TL, 435.000₺)
  const priceMatch = rawText.match(/(\d{1,3}(?:[.,]\d{3})+|\d{6,8})\s*(?:TL|₺)/i);
  const price = priceMatch
    ? parseInt(priceMatch[1].replace(/[.,]/g, ''), 10)
    : 0;

  // Extract mileage (e.g. 142.000 km, 142000 km)
  const kmMatch = rawText.match(/(\d{1,3}(?:[.,]\d{3})+|\d{4,6})\s*km/i);
  const mileageKm = kmMatch
    ? parseInt(kmMatch[1].replace(/[.,]/g, ''), 10)
    : 0;

  // Extract year (1990-2026)
  const yearMatch = rawText.match(/\b(199\d|20[0-2]\d)\b/);
  const year = yearMatch ? parseInt(yearMatch[1], 10) : 2014;

  // Extract city
  const norm = normalizeTurkish(rawText);
  let city = 'İzmir';
  if (norm.includes('manisa')) city = 'Manisa';
  else if (norm.includes('aydin')) city = 'Aydın';
  else if (norm.includes('denizli')) city = 'Denizli';
  else if (norm.includes('balikesir')) city = 'Balıkesir';
  else if (norm.includes('izmir')) city = 'İzmir';

  // Extract tramer
  const tramerMatch = rawText.match(
    /(?:tramer|hasar\s*kayd[ıi])[^\d]{0,20}(\d{1,3}(?:[.,]\d{3})+|\d{3,6})\s*(?:TL|₺)?/i
  );
  const tramerAmount = tramerMatch
    ? parseInt(tramerMatch[1].replace(/[.,]/g, ''), 10)
    : 0;

  // Replaced / painted counts
  const replacedMatch = rawText.match(/(\d+)\s*(?:par[çc]a\s*)?de[ğg]i[şs]en/i);
  const paintedMatch = rawText.match(/(\d+)\s*(?:par[çc]a\s*)?boya/i);

  const heavyDamage = hasHeavyDamageSignal(rawText);

  let daysAgo = 1;
  if (norm.includes('bugun') || norm.includes('saat once')) daysAgo = 0;
  else if (norm.includes('dun')) daysAgo = 1;
  else {
    const dayNumMatch = norm.match(/(\d+)\s*gun\s*once/);
    if (dayNumMatch) daysAgo = parseInt(dayNumMatch[1], 10);
  }

  return {
    platform,
    sourceUrl,
    title: lines[0]?.slice(0, 120) || 'İlan Analizi',
    year,
    price,
    mileageKm,
    city,
    daysAgo,
    heavyDamage,
    tramerAmount,
    replacedPartsCount: replacedMatch ? parseInt(replacedMatch[1], 10) : 0,
    paintedPartsCount: paintedMatch ? parseInt(paintedMatch[1], 10) : 0,
  };
}

export function buildPlatformSearchLinks(prefs: RadarPreferences): PlatformSearchLink[] {
  const minP = Math.round(prefs.minPrice);
  const maxP = Math.round(prefs.maxPrice);

  // Sahibinden city IDs: İzmir=35, Manisa=45, Aydın=9, Denizli=20, Balıkesir=10
  const sahibindenCityMap: Record<string, string> = {
    izmir: '35',
    manisa: '45',
    aydin: '9',
    denizli: '20',
    balikesir: '10',
  };
  const shCities = prefs.targetCities
    .map((c) => sahibindenCityMap[normalizeTurkish(c)])
    .filter(Boolean);
  const shCityParams = shCities.map((id) => `address_city=${id}`).join('&');
  const shDateParam = prefs.maxDaysOld <= 1 ? 'date=1day' : prefs.maxDaysOld <= 3 ? 'date=3days' : 'date=7days';
  const shHeavyParam = prefs.excludeHeavyDamage ? '&a116446=false' : '';
  const sahibindenUrl = `https://www.sahibinden.com/otomobil?${shCityParams}&price_min=${minP}&price_max=${maxP}&${shDateParam}${shHeavyParam}&pagingSize=50&sorting=date_desc`;

  // Arabam.com uses path-based city (/ikinci-el/otomobil/izmir) + days=1 (Son 24 saat)
  const arabamCityMap: Record<string, string> = {
    izmir: 'izmir',
    manisa: 'manisa',
    aydin: 'aydin',
    denizli: 'denizli',
    balikesir: 'balikesir',
  };
  const arCitySlugs = prefs.targetCities
    .map((c) => arabamCityMap[normalizeTurkish(c)])
    .filter(Boolean);
  const primaryArCity = arCitySlugs[0] || 'izmir';
  const arabamUrl = `https://www.arabam.com/ikinci-el/otomobil/${primaryArCity}?minPrice=${minP}&maxPrice=${maxP}&days=1&take=50&sort=startedAt.desc`;

  return [
    {
      platform: 'sahibinden',
      label: 'Sahibinden.com Canlı Liste',
      description: `${prefs.targetCities.join(', ')} · ${(minP / 1000).toFixed(0)}k–${(maxP / 1000).toFixed(0)}k TL · 70k+ km · Son ${prefs.maxDaysOld} Gün`,
      url: sahibindenUrl,
      strategyNote:
        'Şehir ID (35,45,09,20,10), fiyat aralığı, son 3 gün ve ağır hasar filtresi gömülüdür; Opera Köprüsü v1.6 ile 60 sayfaya kadar taranır.',
    },
    {
      platform: 'arabam',
      label: 'Arabam.com Canlı Liste (İl + Son 24 Saat)',
      description: `${prefs.targetCities.join(', ')} · ${(minP / 1000).toFixed(0)}k–${(maxP / 1000).toFixed(0)}k TL · 70k+ km · Son 24 Saat`,
      url: arabamUrl,
      strategyNote:
        'Arabam.com şehir yolu (/izmir, /manisa, ...) ve Son 24 Saat / Son 3 Gün filtreleriyle açılır; Opera Köprüsü v1.6 tüm sayfalardaki ilanları toplar.',
    },
  ];
}

export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isDirectListingUrl(rawUrl: string): boolean {
  if (!isSafeExternalUrl(rawUrl)) return false;
  const lower = rawUrl.toLowerCase();
  if (
    lower.includes('kelime-ile-arama') ||
    lower.includes('query_text=') ||
    lower.includes('searchtext=') ||
    lower.includes('/arama?')
  ) {
    return false;
  }
  return (
    lower.includes('/ilan/') ||
    lower.includes('/detay') ||
    lower.includes('/item/') ||
    /-iid-\d{5,}/.test(lower) ||
    /arabam\.com\/ilan\/\d+/.test(lower)
  );
}

export function resolveListingUrl(
  listing: Pick<ListingInput, 'platform' | 'sourceUrl' | 'listingNo' | 'brandModel' | 'title'>
): string {
  const raw = (listing.sourceUrl || '').trim();
  const no = (listing.listingNo || '').trim();

  if (raw && isDirectListingUrl(raw)) {
    return raw;
  }

  if (no) {
    if (listing.platform === 'sahibinden') {
      return `https://www.sahibinden.com/ilan/vasita-otomobil-${encodeURIComponent(no)}/detay`;
    }
    if (listing.platform === 'arabam') {
      return `https://www.arabam.com/ilan/${encodeURIComponent(no)}`;
    }
    if (listing.platform === 'letgo') {
      return `https://www.letgo.com/item/iid-${encodeURIComponent(no)}`;
    }
  }

  if (raw && isSafeExternalUrl(raw)) {
    return raw;
  }

  const q = encodeURIComponent((listing.brandModel || listing.title || 'otomobil').slice(0, 60));
  if (listing.platform === 'arabam') {
    return `https://www.arabam.com/ikinci-el?searchText=${q}`;
  }
  if (listing.platform === 'letgo') {
    return `https://www.letgo.com/arama?search=${q}`;
  }
  return `https://www.sahibinden.com/otomobil?query_text=${q}`;
}

export function appendListingVisitNote(
  existingNote: string,
  listingNo?: string,
  now = new Date()
): string {
  const trimmed = (existingNote || '').trim();
  const stamp = now.toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const no = (listingNo || '').trim();
  const idTag = no ? `İlan No: #${no}` : 'İlan linki açıldı';
  const visitEntry = no
    ? `${idTag} · İlana gidildi (${stamp})`
    : `${idTag} (${stamp})`;

  if (!trimmed) return visitEntry;
  if (no && trimmed.includes(no) && trimmed.includes('İlana gidildi')) {
    return trimmed;
  }
  if (no && trimmed.includes(no)) {
    return `${trimmed} | İlana gidildi (${stamp})`;
  }
  return `${visitEntry}\n${trimmed}`;
}

export function isSyntheticOrTestListing(
  listing: Partial<AnalyzedListing>
): boolean {
  if (listing.isSeed === true) return true;
  if (typeof listing.id === 'string' && listing.id.startsWith('seed-')) return true;
  if (listing.listingNo === '122999888') return true;
  if (typeof listing.sourceUrl === 'string' && /-ornek-\d+/i.test(listing.sourceUrl)) {
    return true;
  }
  return false;
}

export interface ComparableSearchLinks {
  modelQuery: string;
  yearMin: number;
  yearMax: number;
  kmMin: number;
  kmMax: number;
  sahibindenUrl: string;
  arabamUrl: string;
}

export function buildComparableSearchLinks(
  listing: Pick<ListingInput, 'brandModel' | 'title' | 'year' | 'mileageKm'>,
  prefs?: Pick<RadarPreferences, 'excludeHeavyDamage'>
): ComparableSearchLinks {
  const rawModel = (listing.brandModel || listing.title || 'otomobil')
    .replace(/\b(199\d|20[0-2]\d)\b/g, ' ')
    .replace(/[()—|-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const modelTokens = rawModel.split(' ').filter((t) => t.length >= 2).slice(0, 3);
  const modelQuery = modelTokens.join(' ') || 'otomobil';

  const safeYear = listing.year >= 1995 && listing.year <= 2026 ? listing.year : 2015;
  const yearMin = Math.max(1995, safeYear - 1);
  const yearMax = Math.min(2026, safeYear + 1);

  const safeKm = Math.max(0, Number(listing.mileageKm) || 150000);
  const kmMin = Math.max(0, Math.round((safeKm - 40000) / 10000) * 10000);
  const kmMax = Math.max(kmMin + 40000, Math.round((safeKm + 40000) / 10000) * 10000);

  const encodedQ = encodeURIComponent(modelQuery);
  const shHeavy = prefs?.excludeHeavyDamage !== false ? '&a116446=false' : '';

  const sahibindenUrl = `https://www.sahibinden.com/otomobil?query_text=${encodedQ}&a5_min=${yearMin}&a5_max=${yearMax}&a4_min=${kmMin}&a4_max=${kmMax}${shHeavy}&sorting=price_asc&pagingSize=50`;
  const arabamUrl = `https://www.arabam.com/ikinci-el/otomobil?searchText=${encodedQ}&minYear=${yearMin}&maxYear=${yearMax}&minKm=${kmMin}&maxKm=${kmMax}&sort=price.asc&take=50`;

  return {
    modelQuery,
    yearMin,
    yearMax,
    kmMin,
    kmMax,
    sahibindenUrl,
    arabamUrl,
  };
}
