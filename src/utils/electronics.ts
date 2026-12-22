import { normalizeTurkish } from './scoring.ts';
import type {
  ElectronicsCategory,
  ElectronicsCity,
  ElectronicsCondition,
  ElectronicsDealCall,
  ElectronicsListing,
  ElectronicsListingInput,
  ElectronicsPlatform,
  ElectronicsSearchLink,
} from '../types/electronics.ts';

export const ELECTRONICS_CITIES: ElectronicsCity[] = [
  'İzmir',
  'Didim',
  'Aydın',
  'Kuşadası',
  'Manisa',
];

export const CATEGORY_LABELS: Record<ElectronicsCategory, string> = {
  telefon: 'Telefon (iPhone 11+)',
  playstation: 'PlayStation 5',
  bilgisayar: 'Bilgisayar',
};

const CITY_DISTRICT_PATTERNS: Array<{ city: ElectronicsCity; terms: string[] }> = [
  { city: 'Didim', terms: ['didim', 'altinkum', 'akbuk', 'mavi sehir', 'yenihisar'] },
  { city: 'Kuşadası', terms: ['kusadasi', 'davutlar', 'guzelcamli'] },
  {
    city: 'Aydın',
    terms: ['aydin', 'efeler', 'nazilli', 'soke', 'incirliova', 'germencik', 'kocarli', 'bozdogan', 'cine', 'kuyucak', 'sultanhisar', 'kosk'],
  },
  {
    city: 'Manisa',
    terms: ['manisa', 'yunusemre', 'sehzadeler', 'turgutlu', 'salihli', 'akhisar', 'soma', 'alasehir', 'saruhanli', 'kula', 'demirci', 'gordes'],
  },
  {
    city: 'İzmir',
    terms: [
      'izmir', 'bornova', 'karsiyaka', 'buca', 'konak', 'cigli', 'bayrakli', 'balcova',
      'narlidere', 'guzelbahce', 'gaziemir', 'karabaglar', 'torbali', 'menemen', 'kemalpasa',
      'urla', 'cesme', 'seferihisar', 'menderes', 'aliaga', 'foca', 'bergama', 'odemis',
      'tire', 'selcuk', 'dikili', 'alsancak', 'bostanli', 'hatay', 'sirinyer', 'goztepe',
    ],
  },
];

export function normalizeElectronicsCity(rawText: string): {
  city: ElectronicsCity | null;
  district: string;
} {
  const norm = normalizeTurkish(rawText);
  if (!norm) return { city: null, district: '' };

  for (const group of CITY_DISTRICT_PATTERNS) {
    for (const term of group.terms) {
      const rx = new RegExp(`\\b${term}\\b`);
      if (rx.test(norm)) {
        const displayDistrict =
          term === normalizeTurkish(group.city)
            ? 'Merkez'
            : term.charAt(0).toUpperCase() + term.slice(1);
        return { city: group.city, district: displayDistrict };
      }
    }
  }
  return { city: null, district: '' };
}

export function isSoldElectronicsText(raw: string): boolean {
  const n = normalizeTurkish(raw);
  if (!n) return false;
  const phrases = [
    'bu ilan yayindan kaldirildi',
    'ilan yayindan kaldirildi',
    'ilan yayinda degil',
    'ilana ulasilamiyor',
    'yayin suresi doldu',
    'satilmistir',
    'satis yapildi',
    'kapora alindi',
    'rezerve edildi',
    'urun satildi',
    'cihaz satildi',
  ];
  if (phrases.some((p) => n.includes(p))) return true;
  return /\bsatildi\b/.test(n) && !/\bsatilik\b/.test(n);
}

/**
 * Strictly checks whether text represents an iPhone 11 or newer model.
 */
export function parseIphoneModel(text: string): {
  eligible: boolean;
  generation: number | null;
  canonicalName: string;
  storageGb: number | null;
} {
  const n = normalizeTurkish(text);
  const match = n.match(
    /\b(?:iphone|i\s*phone)\s*(1[1-9])\s*(pro\s*max|promax|pro|plus|mini|air|e)?\b/i
  );
  if (!match) {
    return { eligible: false, generation: null, canonicalName: '', storageGb: null };
  }

  const gen = Number(match[1]);
  if (!Number.isFinite(gen) || gen < 11 || gen > 19) {
    return { eligible: false, generation: gen, canonicalName: '', storageGb: null };
  }

  const rawVariant = (match[2] || '').replace(/\s+/g, '');
  let variant = '';
  if (rawVariant === 'promax') variant = 'Pro Max';
  else if (rawVariant === 'pro') variant = 'Pro';
  else if (rawVariant === 'plus') variant = 'Plus';
  else if (rawVariant === 'mini') variant = 'Mini';
  else if (rawVariant === 'air') variant = 'Air';
  else if (rawVariant === 'e') variant = 'e';

  const storageMatch = n.match(/\b(64|128|256|512|1024)\s*(?:gb)?\b|\b(1|2)\s*tb\b/i);
  let storageGb: number | null = null;
  if (storageMatch) {
    if (storageMatch[2]) storageGb = Number(storageMatch[2]) * 1024;
    else storageGb = Number(storageMatch[1]);
  }

  const canonicalName = `iPhone ${gen}${variant ? ` ${variant}` : ''}`;
  return { eligible: true, generation: gen, canonicalName, storageGb };
}

export function isEligibleIphone11Plus(text: string): boolean {
  return parseIphoneModel(text).eligible;
}

export function isEligiblePs5(text: string): boolean {
  const n = normalizeTurkish(text);
  return /\b(?:ps\s*5|playstation\s*5)\b/.test(n);
}

/**
 * Rejects TV listings completely, plus boxes, accessories, controllers-only, games, rentals, and broken hardware.
 */
export function isElectronicsJunkOrAccessory(
  text: string,
  category?: ElectronicsCategory
): boolean {
  const n = normalizeTurkish(text);
  if (!n) return true;

  // TV research is explicitly removed; also reject multi-card Letgo banner dumps
  if (
    /\b(?:televizyon|smart\s*tv|oled\s*tv|qled\s*tv|4k\s*tv|uhd\s*tv|led\s*tv|tv\s*kumanda|aski\s*aparati|tv\s*sehpa|tv\s*unitesi|zirve\s*ilanlar|tumunu\s*gor)\b/.test(
      n
    )
  ) {
    return true;
  }

  const commonJunk = [
    /\bbos\s*kutu\b/,
    /\bsadece\s*kutu\b/,
    /\bkutusu\s*satilik\b/,
    /\byedek\s*parca\b/,
    /\bparca\s*niyetine\b/,
    /\bhurda\b/,
    /\barizali\b/,
    /\bcalismiyor\b/,
    /\bekran\s*kirik\b/,
    /\bekrani\s*kirik\b/,
    /\bic\s*ekran\s*kirik\b/,
    /\bpanel\s*kirik\b/,
    /\bpanel\s*arizali\b/,
    /\bcizgili\s*ekran\b/,
    /\bicloud\s*kilit/,
    /\bfmi\s*acik\b/,
    /\banakart\s*arizali\b/,
    /\bkiralik\b/,
    /\balinir\b/,
    /\balacagim\b/,
    /\baraniyor\b/,
    /\btamir\s*edilir\b/,
    /\bteknik\s*servis\b/,
    /\botolastik\b/,
    /\boto\s*lastik\b/,
    /\bkapora\b/,
  ];
  if (commonJunk.some((rx) => rx.test(n))) return true;

  if (category === 'telefon') {
    const phoneJunk = [
      /\bkilif\b/,
      /\bsilikon\s*kilif\b/,
      /\bekran\s*koruyucu\b/,
      /\bcam\s*film/,
      /\bhayalet\s*cam\b/,
      /\blens\s*koruyucu\b/,
      /\bsarj\s*aleti\b/,
      /\bsarj\s*kablosu\b/,
      /\badaptor\b/,
      /\bmagsafe\b/,
      /\bpowerbank\b/,
      /\bairpods\b/,
      /\bkulaklik\b/,
      /\bpil\s*degisim\b/,
      /\bekran\s*degisim\b/,
      /\bsadece\s*anakart\b/,
      /\bfake\b/,
      /\breplika\b/,
      /\btoplama\s*cihaz\b/,
      /\bdemosu\b/,
      /\bdemo\s*cihaz\b/,
    ];
    if (phoneJunk.some((rx) => rx.test(n))) return true;
  }

  if (category === 'playstation') {
    // Reject non-PS5 consoles & accessories/games/accounts/controllers-only
    if (!isEligiblePs5(n)) return true;
    const psJunk = [
      /\bsadece\s*kol\b/,
      /\bdualsense\b(?!.*\b(?:konsol|slim|pro|dijital|digital|cd|1tb|825gb|2tb|cihaz|ps5\s*set)\b)/,
      /\boyun\s*kolu\b/,
      /\bkol\s*tamir/,
      /\boyun\s*cd\b/,
      /\bsadece\s*oyun\b/,
      /\bps5\s*oyun\b/,
      /\bfifa\s*2[3456]\b(?!.*\b(?:konsol|slim|pro|1tb|825gb|2tb|kol)\b)/,
      /\bhesap\s*satilik\b/,
      /\bpsn\s*hesap\b/,
      /\bplaystation\s*plus\b/,
      /\bps\s*plus\b/,
      /\bsogutucu\s*stand\b/,
      /\bsogutucu\s*stant\b/,
      /\bdikey\s*stand\b/,
      /\bplaystation\s*portal\b/,
      /\bps\s*portal\b/,
      /\bvr\s*2?\b(?!.*\b(?:konsol|slim|pro|1tb|825gb)\b)/,
      /\bsarj\s*istasyonu\b/,
      /\bkablo\b(?!.*\b(?:konsol|slim|pro|1tb|825gb)\b)/,
      /\bkapak\b(?!.*\b(?:konsol|slim|pro|1tb|825gb)\b)/,
    ];
    if (psJunk.some((rx) => rx.test(n))) return true;
  }

  if (category === 'bilgisayar') {
    const pcJunk = [
      /\bsadece\s*mouse\b/,
      /\bsadece\s*klavye\b/,
      /\blaptop\s*cantasi\b/,
      /\bnotebook\s*cantasi\b/,
      /\bsogutucu\b/,
      /\bmousepad\b/,
      /\bweb\s*cam\b/,
      /\badaptor\b/,
      /\bsarj\s*aleti\b/,
      /\bbos\s*kasa\b/,
      /\bklavye\s*mouse\s*set\b/,
      /\bbilgisayar\s*masasi\b/,
      /\boyuncu\s*koltugu\b/,
      /\bsadece\s*ram\b/,
      /\bsadece\s*ssd\b/,
      /\bmonitor\s*kolu\b/,
    ];
    if (pcJunk.some((rx) => rx.test(n))) return true;
  }

  return false;
}

export function detectElectronicsCategory(
  text: string,
  hint?: ElectronicsCategory | 'auto'
): ElectronicsCategory | null {
  const n = normalizeTurkish(text);

  // Explicitly skip TV listings everywhere
  if (
    /\b(?:televizyon|smart\s*tv|oled\s*tv|qled\s*tv|4k\s*tv|uhd\s*tv|android\s*tv|google\s*tv|led\s*tv|\d{2}\s*(?:inc|ekran)\s*tv)\b/.test(
      n
    )
  ) {
    return null;
  }

  if (/\b(?:iphone|i\s*phone)\b/.test(n)) {
    return 'telefon';
  }
  if (/\b(?:ps\s*5|playstation\s*5)\b/.test(n)) {
    return 'playstation';
  }
  // Reject PS4/PS3 so PlayStation radar focuses strictly on PlayStation 5
  if (/\b(?:ps\s*[1-4]|playstation\s*[1-4])\b/.test(n)) {
    return null;
  }
  if (
    /\b(?:macbook|imac|mac\s*mini|gaming\s*laptop|laptop|notebook|dizustu|masaustu\s*bilgisayar|oyuncu\s*bilgisayari|rtx\s*\d{4}|gtx\s*\d{4}|thinkpad|ideapad|zenbook|vivobook|victus|legion|rog\s*strix|monster\s*abra|monster\s*tulpar|excalibur)\b/.test(
      n
    )
  ) {
    return 'bilgisayar';
  }

  if (hint && hint !== 'auto') return hint;
  return null;
}

export function parsePlayStation5Spec(text: string): { canonicalName: string; storageOrSpec: string } {
  const n = normalizeTurkish(text);
  const controllerMatch = n.match(/\b([1-4])\s*(?:adet\s*)?(?:kol|dualsense)\b/);
  const ctrl = controllerMatch ? `${controllerMatch[1]} Kol` : '';
  const storage = /\b2\s*tb\b/.test(n)
    ? '2TB'
    : /\b1\s*tb\b/.test(n)
      ? '1TB'
      : /\b825\s*gb\b/.test(n)
        ? '825GB'
        : '';

  if (/\bps\s*5\s*pro\b|\bplaystation\s*5\s*pro\b/.test(n)) {
    return { canonicalName: 'PlayStation 5 Pro', storageOrSpec: [storage || '2TB', ctrl].filter(Boolean).join(' · ') };
  }
  if (/\bps\s*5\s*slim\b|\bplaystation\s*5\s*slim\b/.test(n)) {
    const dig = /\bdijital|digital\b/.test(n) ? ' Dijital' : ' CD';
    return { canonicalName: `PlayStation 5 Slim${dig}`, storageOrSpec: [storage || '1TB', ctrl].filter(Boolean).join(' · ') };
  }
  const dig = /\bdijital|digital\b/.test(n) ? ' Dijital' : ' CD';
  return { canonicalName: `PlayStation 5${dig}`, storageOrSpec: [storage || '825GB', ctrl].filter(Boolean).join(' · ') };
}

export function parseComputerSpec(text: string): { canonicalName: string; storageOrSpec: string } {
  const n = normalizeTurkish(text);
  const macMatch = n.match(/\bmacbook\s*(air|pro)?\s*(m[1-4](?:\s*pro|\s*max)?)?\b/);
  if (macMatch) {
    const line = macMatch[1] ? ` ${macMatch[1].charAt(0).toUpperCase() + macMatch[1].slice(1)}` : '';
    const chip = macMatch[2] ? ` ${macMatch[2].toUpperCase()}` : '';
    const storage = /\b1\s*tb\b/.test(n) ? '1TB' : /\b512\s*gb\b/.test(n) ? '512GB' : /\b256\s*gb\b/.test(n) ? '256GB' : '';
    const ramMatch = n.match(/\b(8|16|18|24|32|36)\s*gb\s*ram\b/);
    const ram = ramMatch ? `${ramMatch[1]}GB` : '';
    return {
      canonicalName: `MacBook${line}${chip}`,
      storageOrSpec: [ram, storage].filter(Boolean).join(' · ') || 'Apple Silicon',
    };
  }
  const gpuMatch = n.match(/\b(rtx|gtx)\s*(\d{4}(?:\s*ti)?)\b/);
  const cpuMatch = n.match(/\b(i[3579]|ryzen\s*[3579])\b/);
  const ramMatch = n.match(/\b(8|16|24|32|64)\s*gb\s*(?:ram)?\b/);
  const ssdMatch = n.match(/\b(256|512)\s*gb\s*ssd|\b(1|2)\s*tb\s*ssd/);

  const brands = ['lenovo', 'asus', 'msi', 'hp', 'dell', 'acer', 'monster', 'huawei', 'casper', 'apple', 'gigabyte'];
  const brandFound = brands.find((b) => new RegExp(`\\b${b}\\b`).test(n));
  const brandLabel = brandFound ? brandFound.charAt(0).toUpperCase() + brandFound.slice(1) : /\bmasaustu|kasa\b/.test(n) ? 'Masaüstü PC' : 'Laptop';

  const gpu = gpuMatch ? `${gpuMatch[1].toUpperCase()} ${gpuMatch[2].toUpperCase()}` : '';
  const cpu = cpuMatch ? cpuMatch[1].toUpperCase() : '';
  const ram = ramMatch ? `${ramMatch[1]}GB RAM` : '';
  const ssd = ssdMatch ? (ssdMatch[2] ? `${ssdMatch[2]}TB SSD` : `${ssdMatch[1]}GB SSD`) : '';

  return {
    canonicalName: [brandLabel, gpu || cpu].filter(Boolean).join(' '),
    storageOrSpec: [ram, ssd, gpu && cpu ? cpu : ''].filter(Boolean).join(' · ') || 'Standart',
  };
}

/**
 * Reasonable Turkish second-hand baseline market medians (TRY) for flip-profit calculation.
 */
export function estimateElectronicsBaselineValue(
  category: ElectronicsCategory,
  brandModel: string,
  storageOrSpec: string,
  isForeignDevice = false
): number {
  const n = normalizeTurkish(`${brandModel} ${storageOrSpec}`);

  if (category === 'telefon') {
    let base = 20000;
    if (/iphone 16 pro max/.test(n)) base = 84000;
    else if (/iphone 16 pro/.test(n)) base = 74000;
    else if (/iphone 16 plus/.test(n)) base = 62000;
    else if (/iphone 16/.test(n)) base = 54000;
    else if (/iphone 15 pro max/.test(n)) base = 68000;
    else if (/iphone 15 pro/.test(n)) base = 58000;
    else if (/iphone 15 plus/.test(n)) base = 46000;
    else if (/iphone 15/.test(n)) base = 41000;
    else if (/iphone 14 pro max/.test(n)) base = 53000;
    else if (/iphone 14 pro/.test(n)) base = 45000;
    else if (/iphone 14 plus/.test(n)) base = 35000;
    else if (/iphone 14/.test(n)) base = 31500;
    else if (/iphone 13 pro max/.test(n)) base = 41000;
    else if (/iphone 13 pro/.test(n)) base = 36000;
    else if (/iphone 13 mini/.test(n)) base = 25000;
    else if (/iphone 13/.test(n)) base = 27500;
    else if (/iphone 12 pro max/.test(n)) base = 29000;
    else if (/iphone 12 pro/.test(n)) base = 24500;
    else if (/iphone 12 mini/.test(n)) base = 16500;
    else if (/iphone 12/.test(n)) base = 19500;
    else if (/iphone 11 pro max/.test(n)) base = 20000;
    else if (/iphone 11 pro/.test(n)) base = 17500;
    else if (/iphone 11/.test(n)) base = 13500;

    if (/\b256\b/.test(n)) base *= 1.09;
    else if (/\b512\b/.test(n)) base *= 1.18;
    else if (/\b1024|1tb\b/.test(n)) base *= 1.28;

    if (isForeignDevice) base *= 0.62;
    return Math.round(base / 250) * 250;
  }

  if (category === 'playstation') {
    if (/playstation 5 pro/.test(n)) return 36000;
    if (/playstation 5 slim dijital/.test(n)) return 21500;
    if (/playstation 5 slim/.test(n)) return 24000;
    if (/playstation 5 dijital/.test(n)) return 19500;
    return 22000;
  }

  // bilgisayar
  if (/macbook pro m4/.test(n)) return 72000;
  if (/macbook pro m3/.test(n)) return 56000;
  if (/macbook pro m2/.test(n)) return 42000;
  if (/macbook pro m1/.test(n)) return 32000;
  if (/macbook air m3/.test(n)) return 40000;
  if (/macbook air m2/.test(n)) return 31000;
  if (/macbook air m1/.test(n)) return 22000;
  if (/rtx\s*4080|rtx\s*4090/.test(n)) return 68000;
  if (/rtx\s*4070/.test(n)) return 44000;
  if (/rtx\s*4060/.test(n)) return 30000;
  if (/rtx\s*4050/.test(n)) return 23500;
  if (/rtx\s*3060|rtx\s*3070/.test(n)) return 24000;
  if (/rtx\s*3050/.test(n)) return 18500;
  if (/gtx\s*1650|gtx\s*1660/.test(n)) return 13500;
  if (/i7|ryzen 7/.test(n)) return 19000;
  if (/i5|ryzen 5/.test(n)) return 14000;
  return 11000;
}

/**
 * Prevents bogus snippet/installment/accessory prices from entering the pool
 * (e.g. an iPhone 13 listed at 2.500 TL or PS5 at 3.000 TL).
 */
export function isRealisticElectronicsPrice(
  category: ElectronicsCategory,
  brandModel: string,
  storageOrSpec: string,
  price: number,
  isForeignDevice = false
): boolean {
  if (!Number.isFinite(price) || price <= 0) return false;
  const baseline = estimateElectronicsBaselineValue(category, brandModel, storageOrSpec, isForeignDevice);
  const minRatio = category === 'bilgisayar' ? 0.35 : 0.42;
  const maxRatio = 1.9;
  const absoluteMin =
    category === 'playstation'
      ? 11000
      : category === 'telefon'
        ? isForeignDevice
          ? 4500
          : 6500
        : 6500;
  return price >= Math.max(absoluteMin, Math.round(baseline * minRatio)) && price <= Math.round(baseline * maxRatio);
}

export function buildElectronicsBenchmarkKey(input: {
  category: ElectronicsCategory;
  brandModel: string;
  storageOrSpec: string;
  isForeignDevice?: boolean;
}): string {
  const normModel = normalizeTurkish(input.brandModel).replace(/\s+/g, '-');
  const normSpec =
    input.category === 'telefon'
      ? (input.storageOrSpec.match(/\b(64|128|256|512|1024)\s*GB|1\s*TB/i)?.[0] || '')
          .toLowerCase()
          .replace(/\s+/g, '')
      : '';
  const foreignTag = input.category === 'telefon' && input.isForeignDevice ? '-yd' : '-tr';
  return `${input.category}:${normModel}${normSpec ? `-${normSpec}` : ''}${input.category === 'telefon' ? foreignTag : ''}`;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

export function applyElectronicsBenchmarksAndScore(
  items: ElectronicsListingInput[],
  existingMeta?: Map<string, { id: string; watchStatus: ElectronicsListing['watchStatus']; personalNote: string; createdAtIso: string }>
): ElectronicsListing[] {
  const priceGroups = new Map<string, number[]>();
  const keyCache = items.map((item) => {
    const key = buildElectronicsBenchmarkKey(item);
    if (item.price > 0) {
      const arr = priceGroups.get(key) ?? [];
      arr.push(item.price);
      priceGroups.set(key, arr);
    }
    return key;
  });

  const nowIso = new Date().toISOString();

  return items.map((item, idx) => {
    const benchmarkKey = keyCache[idx];
    const groupPrices = priceGroups.get(benchmarkKey) ?? [];
    const peerCount = groupPrices.length;
    const peerMedianPrice = peerCount >= 2 ? median(groupPrices) : 0;
    const baseline = estimateElectronicsBaselineValue(
      item.category,
      item.brandModel,
      item.storageOrSpec,
      Boolean(item.isForeignDevice)
    );
    const estimatedMarketValue =
      peerCount >= 3
        ? Math.round((peerMedianPrice * 0.65 + baseline * 0.35) / 100) * 100
        : peerCount === 2
          ? Math.round((peerMedianPrice * 0.45 + baseline * 0.55) / 100) * 100
          : baseline;

    const marketDiffPercent =
      estimatedMarketValue > 0
        ? Math.round(((estimatedMarketValue - item.price) / estimatedMarketValue) * 1000) / 10
        : 0;

    // Conservative quick-resale target (94% of market median) for fast flip profit
    const quickSalePrice = Math.round((estimatedMarketValue * 0.94) / 100) * 100;
    const estimatedProfit = Math.round(quickSalePrice - item.price);
    const roiPercent =
      item.price > 0 ? Math.round((estimatedProfit / item.price) * 1000) / 10 : 0;
    const negotiationTargetPrice = Math.round((item.price * 0.9) / 100) * 100;
    const maxBuyPrice = Math.round((quickSalePrice * 0.85) / 100) * 100;

    // Strict eligibility rules
    let disqualifiedReason: string | null = null;
    if (item.category === 'telefon' && !parseIphoneModel(`${item.brandModel} ${item.title}`).eligible) {
      disqualifiedReason = 'Sadece iPhone 11 ve üstü modeller alınır.';
    } else if (item.category === 'playstation' && !isEligiblePs5(`${item.brandModel} ${item.title}`)) {
      disqualifiedReason = 'Sadece PlayStation 5 (PS5) alınır.';
    } else if (item.daysAgo > 3 && item.platform === 'sahibinden') {
      disqualifiedReason = 'Son 3 günden eski ilan.';
    } else if (isElectronicsJunkOrAccessory(`${item.title} ${item.rawTextSnippet ?? ''}`, item.category)) {
      disqualifiedReason = 'Aksesuar, kutu veya arızalı/kapsam dışı ilan.';
    } else if (!isRealisticElectronicsPrice(item.category, item.brandModel, item.storageOrSpec, item.price, Boolean(item.isForeignDevice))) {
      disqualifiedReason = 'Fiyat gerçekçi ürün bandının dışında (taksit/aksesuar/hatalı kart olabilir).';
    }

    // 100-point scoring optimized for flip profit (al-sat)
    let pricePts = 22;
    if (marketDiffPercent >= 25) pricePts = 52;
    else if (marketDiffPercent >= 18) pricePts = 45;
    else if (marketDiffPercent >= 12) pricePts = 38;
    else if (marketDiffPercent >= 6) pricePts = 30;
    else if (marketDiffPercent >= 0) pricePts = 22;
    else if (marketDiffPercent >= -8) pricePts = 13;
    else pricePts = 4;

    let condPts = 9;
    if (item.condition === 'sifir_gibi') condPts = 16;
    else if (item.condition === 'cok_iyi') condPts = 13;
    else if (item.condition === 'iyi') condPts = 10;
    else if (item.condition === 'orta') condPts = 6;
    if (typeof item.batteryHealth === 'number') {
      if (item.batteryHealth >= 90) condPts = Math.min(16, condPts + 2);
      else if (item.batteryHealth < 78) condPts = Math.max(4, condPts - 3);
    }

    // Freshness (Son 3 gün)
    const freshPts = item.daysAgo <= 0 ? 14 : item.daysAgo === 1 ? 12 : item.daysAgo <= 3 ? 9 : 3;

    // Trust & price verification
    let trustPts = 5;
    if (item.priceVerified) trustPts += 2;
    if (item.category === 'telefon' && item.isForeignDevice) trustPts -= 4;
    if (item.hasBoxOrWarranty) trustPts += 3;
    if (item.rawDetailsFetched) trustPts += 1;
    trustPts = Math.max(0, Math.min(10, trustPts));

    // City priority: İzmir & Didim top priority
    const cityPts =
      item.city === 'İzmir' || item.city === 'Didim'
        ? 8
        : item.city === 'Kuşadası' || item.city === 'Aydın'
          ? 6
          : 5;

    const rawTotal = pricePts + condPts + freshPts + trustPts + cityPts;
    const scoreTotal = disqualifiedReason ? Math.min(25, rawTotal) : Math.max(0, Math.min(100, Math.round(rawTotal)));

    let dealCall: ElectronicsDealCall = 'PİYASA FİYATI';
    if (disqualifiedReason || marketDiffPercent < -8) dealCall = 'PAHALI / GEÇ';
    else if (estimatedProfit >= 2500 && marketDiffPercent >= 14 && scoreTotal >= 75) dealCall = 'FIRSAT / HEMEN YAZ';
    else if (estimatedProfit >= 800 || marketDiffPercent >= 6 || scoreTotal >= 64) dealCall = 'PAZARLIKLA ALINIR';

    const pros: string[] = [];
    const cons: string[] = [];
    if (estimatedProfit > 0) {
      pros.push(`Al-sat hızlı satışta (~${quickSalePrice.toLocaleString('tr-TR')} TL) +${estimatedProfit.toLocaleString('tr-TR')} TL (%${roiPercent}) net marj.`);
    }
    if (item.city === 'İzmir' || item.city === 'Didim') {
      pros.push(`Öncelikli elden teslim bölgesi: ${item.city}.`);
    }
    if (item.daysAgo <= 3) pros.push('Son 3 gün içinde eklenmiş güncel ilan.');
    if (item.hasBoxOrWarranty) pros.push('Kutu / fatura veya garanti avantajı.');
    if (typeof item.batteryHealth === 'number' && item.batteryHealth >= 88) {
      pros.push(`Pil sağlığı yüksek (%${item.batteryHealth}).`);
    }
    if (item.priceVerified) pros.push('Fiyat doğrudan ilan kartından/sayfasından doğrulandı.');
    if (peerCount >= 2) pros.push(`Havuzda ${peerCount} benzer emsalle kıyaslandı.`);

    if (!item.priceVerified) cons.push('Fiyat arama özetinden okundu — ilana girip güncel fiyatı doğrula.');
    if (marketDiffPercent < -5) cons.push(`Piyasa değerinin %${Math.abs(marketDiffPercent)} üzerinde fiyatlanmış.`);
    if (item.isForeignDevice) cons.push('Yurt dışı / kayıtsız cihaz — IMEI & kayıt durumunu mutlaka teyit et.');
    if (typeof item.batteryHealth === 'number' && item.batteryHealth < 80) {
      cons.push(`Pil sağlığı düşük (%${item.batteryHealth}) — pil masrafını düş.`);
    }
    if (disqualifiedReason) cons.push(disqualifiedReason);

    let verdict = '';
    if (disqualifiedReason) {
      verdict = `Elendi: ${disqualifiedReason}`;
    } else if (dealCall === 'FIRSAT / HEMEN YAZ') {
      verdict = `Güçlü al-sat fırsatı! Hızlı satışta ~+${estimatedProfit.toLocaleString('tr-TR')} TL (%${roiPercent}) kâr. Hemen ${negotiationTargetPrice.toLocaleString('tr-TR')} TL teklifle yaz.`;
    } else if (dealCall === 'PAZARLIKLA ALINIR') {
      verdict = `Pazarlıkla kârlı: Tavan alış ${maxBuyPrice.toLocaleString('tr-TR')} TL. ${negotiationTargetPrice.toLocaleString('tr-TR')} TL bandında alınırsa iyi marj bırakır.`;
    } else if (dealCall === 'PİYASA FİYATI') {
      verdict = `Piyasa seviyesinde (~${estimatedMarketValue.toLocaleString('tr-TR')} TL). Al-sat için en az ${maxBuyPrice.toLocaleString('tr-TR')} TL’ye çekilmeli.`;
    } else {
      verdict = `Emsal fiyatının üzerinde (${estimatedMarketValue.toLocaleString('tr-TR')} TL civarı). Daha kârlı ilanları bekle.`;
    }

    const fallbackId = `${item.platform}-${item.category}-${item.listingNo || normalizeTurkish(item.title).slice(0, 28).replace(/\s+/g, '-')}-${item.price}`;
    const meta = existingMeta?.get(item.listingNo || item.sourceUrl || fallbackId);

    return {
      ...item,
      id: meta?.id ?? fallbackId,
      benchmarkKey,
      peerCount,
      peerMedianPrice: peerMedianPrice || estimatedMarketValue,
      estimatedMarketValue,
      quickSalePrice,
      marketDiffPercent,
      estimatedProfit,
      roiPercent,
      negotiationTargetPrice,
      maxBuyPrice,
      scoreTotal,
      dealCall,
      verdict,
      pros,
      cons,
      watchStatus: meta?.watchStatus ?? 'yeni',
      personalNote: meta?.personalNote ?? '',
      eligible: !disqualifiedReason,
      disqualifiedReason,
      createdAtIso: meta?.createdAtIso ?? nowIso,
      updatedAtIso: nowIso,
    };
  });
}

export function extractElectronicsListingNo(text: string): string {
  const s = String(text || '');
  const sh = s.match(/sahibinden\.com\/[^\s|]*?-(\d{8,11})(?:\/detay|\b|\?)/i);
  if (sh) return sh[1];
  const lg = s.match(/letgo\.com\/item\/[^\s|]*?(\d{7,12})(?:[?#\s|]|$)/i);
  if (lg) return lg[1];
  const no = s.match(/(?:ilan\s*no|id)\s*[:#]?\s*(\d{7,12})/i);
  if (no) return no[1];
  return '';
}

/**
 * Extracts the most reliable TRY device price from a line, ignoring monthly installments,
 * shipping fees, and deposits ("x 12", "aylık", "taksit", "kargo", "kapora").
 */
export function parsePriceTry(
  line: string,
  expectedBaseline?: number
): number | null {
  const regex = /(\d{1,3}(?:[.,]\d{3})+|\d{4,6})(?:[.,]\d{1,2})?\s*(?:TL|₺)/gi;
  const preferred: number[] = [];
  const allValid: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(line)) !== null) {
    const val = parseInt(m[1].replace(/[.,]/g, ''), 10);
    if (!Number.isFinite(val) || val < 4000 || val > 200000) continue;
    allValid.push(val);

    const beforeRaw = normalizeTurkish(line.slice(Math.max(0, m.index - 14), m.index));
    const afterRaw = normalizeTurkish(line.slice(m.index + m[0].length, Math.min(line.length, m.index + m[0].length + 14)));
    // Only skip when the immediate label attaches to THIS amount (e.g., "aylık 2.500 TL", "2.500 TL x 12", "kapora 1.000 TL")
    const isInstallmentBefore = /\b(aylik|kapora|pesinat|kargo|indirim|kupon)\s*[:=-]?\s*$/.test(beforeRaw);
    const isInstallmentAfter = /^\s*(x\s*\d+|aylik|taksit)/.test(afterRaw);
    if (isInstallmentBefore || isInstallmentAfter) {
      continue;
    }
    preferred.push(val);
  }
  const pool = preferred.length > 0 ? preferred : allValid;
  if (pool.length === 0) return null;
  if (pool.length === 1 || !expectedBaseline) return pool[0];
  // When multiple prices appear in a snippet, choose the one closest to the model baseline
  return [...pool].sort(
    (a, b) => Math.abs(a - expectedBaseline) - Math.abs(b - expectedBaseline)
  )[0];
}

function parseDaysAgoFromLine(line: string): { daysAgo: number; label: string } {
  const n = normalizeTurkish(line);
  if (/\b(az once|simdi|dakika|saat once|bugun|son 24 saat)\b/.test(n)) {
    return { daysAgo: 0, label: 'Bugün' };
  }
  if (/\bdun\b/.test(n)) return { daysAgo: 1, label: 'Dün' };
  const dMatch = n.match(/(\d+)\s*gun\s*once/);
  if (dMatch) {
    const d = Number(dMatch[1]);
    return { daysAgo: d, label: `${d} gün önce` };
  }
  return { daysAgo: 0, label: 'Son 3 gün' };
}

function parseCondition(line: string): ElectronicsCondition {
  const n = normalizeTurkish(line);
  if (/\bsifir\s*gibi|kapali\s*kutu|hic\s*kullanilma|sifir\b/.test(n)) return 'sifir_gibi';
  if (/\bcok\s*temiz|hatasiz|kusursuz|tertemiz|ciziksiz\b/.test(n)) return 'cok_iyi';
  if (/\btemiz|sorunsuz|iyi\s*durumda\b/.test(n)) return 'iyi';
  if (/\bcizik|ezik|orta\s*durumda|kozmetik\b/.test(n)) return 'orta';
  return 'bilinmiyor';
}

export function parseRawElectronicsText(
  rawText: string,
  options?: {
    platformHint?: ElectronicsPlatform | 'auto';
    categoryHint?: ElectronicsCategory | 'auto';
    cityFallback?: ElectronicsCity;
    defaultUrl?: string;
    isDetailPage?: boolean;
    priceVerified?: boolean;
  }
): ElectronicsListingInput[] {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 12);

  const out: ElectronicsListingInput[] = [];
  const seenKeys = new Set<string>();

  for (const line of lines) {
    if (isSoldElectronicsText(line)) continue;

    const category = detectElectronicsCategory(line, options?.categoryHint);
    if (!category) continue;
    if (isElectronicsJunkOrAccessory(line, category)) continue;

    const norm = normalizeTurkish(line);
    let brandModel = '';
    let storageOrSpec = '';
    let isForeignDevice = false;

    if (category === 'telefon') {
      const ip = parseIphoneModel(line);
      if (!ip.eligible) continue;
      brandModel = ip.canonicalName;
      storageOrSpec = ip.storageGb ? `${ip.storageGb === 1024 ? '1TB' : `${ip.storageGb}GB`}` : '128GB';
      isForeignDevice = /\b(yurt\s*disi|yurtdisi|kayitsiz|\byd\b|esim|pasaport\s*kayit\s*yok)\b/.test(norm);
    } else if (category === 'playstation') {
      if (!isEligiblePs5(line)) continue;
      const ps = parsePlayStation5Spec(line);
      brandModel = ps.canonicalName;
      storageOrSpec = ps.storageOrSpec;
    } else {
      const pc = parseComputerSpec(line);
      brandModel = pc.canonicalName;
      storageOrSpec = pc.storageOrSpec;
    }

    const baseline = estimateElectronicsBaselineValue(category, brandModel, storageOrSpec, isForeignDevice);
    const price = parsePriceTry(line, baseline);
    if (!price) continue;
    if (!isRealisticElectronicsPrice(category, brandModel, storageOrSpec, price, isForeignDevice)) {
      continue;
    }

    let platform: ElectronicsPlatform = 'manuel';
    if (options?.platformHint && options.platformHint !== 'auto') {
      platform = options.platformHint;
    } else if (/letgo\.com/i.test(line)) {
      platform = 'letgo';
    } else if (/sahibinden\.com/i.test(line)) {
      platform = 'sahibinden';
    }

    const urlMatch = line.match(/https?:\/\/[^\s|]+/i);
    const sourceUrl = urlMatch ? urlMatch[0].replace(/[),;]+$/, '') : options?.defaultUrl || '';
    const listingNo = extractElectronicsListingNo(line) || extractElectronicsListingNo(sourceUrl);

    const loc = normalizeElectronicsCity(line);
    const city = loc.city ?? options?.cityFallback ?? null;
    if (!city) continue;

    // Enforce Letgo city rule: strictly İzmir or Didim
    if (platform === 'letgo' && city !== 'İzmir' && city !== 'Didim') continue;

    const { daysAgo, label: listingDateStr } = parseDaysAgoFromLine(line);
    if (platform === 'sahibinden' && daysAgo > 3) continue;

    let batteryHealth: number | null = null;
    if (category === 'telefon') {
      const batMatch = norm.match(/\bpil\s*(?:sagligi|saglik|orani|durumu)?\s*[:%]?\s*(100|[6-9]\d)\b/);
      if (batMatch) batteryHealth = Number(batMatch[1]);
    }

    const hasBoxOrWarranty = /\b(kutulu|kutu\s*var|faturali|fatura\s*var|garantili|garanti\s*var|tr\s*cihaz)\b/.test(norm);

    const titlePart = line
      .split('|')[0]
      .replace(/https?:\/\/\S+/g, '')
      .replace(/(?:Öne Çıkan|Elden Al,\s*Kartla Öde|Plus Platinum|Zirve İlanlar|Tümünü Gör)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);

    const dedupeKey = listingNo || sourceUrl || `${platform}:${category}:${brandModel}:${price}:${city}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    out.push({
      platform,
      listingNo: listingNo || undefined,
      sourceUrl,
      category,
      title: titlePart || `${brandModel} ${storageOrSpec}`,
      brandModel,
      storageOrSpec,
      price,
      priceVerified: Boolean(options?.priceVerified || options?.isDetailPage || line.includes('| PV:1')),
      city,
      district: loc.district || 'Merkez',
      listingDateStr,
      daysAgo,
      condition: parseCondition(line),
      isForeignDevice,
      batteryHealth,
      hasBoxOrWarranty,
      rawDetailsFetched: Boolean(options?.isDetailPage),
      rawTextSnippet: line.replace(/\| PV:1/g, '').slice(0, 260),
    });
  }

  return out;
}

export function buildElectronicsSearchLinks(): ElectronicsSearchLink[] {
  return [
    // Sahibinden — Son 3 Gün — İzmir (address_city=35) & Didim/Aydın (address_city=9)
    {
      id: 'sh-iphone-izmir',
      platform: 'sahibinden',
      category: 'telefon',
      cityLabel: 'İzmir',
      label: 'Sahibinden İzmir — iPhone 11+ (Son 3 Gün)',
      description: 'İzmir (35) ilinde son 3 günde eklenen Apple iPhone ilanları (en yeniden eskiye).',
      url: 'https://www.sahibinden.com/cep-telefonu-modeller-apple?address_city=35&date=3days&pagingSize=50&sorting=date_desc',
      freshness: 'Son 3 gün',
    },
    {
      id: 'sh-iphone-didim',
      platform: 'sahibinden',
      category: 'telefon',
      cityLabel: 'Didim (Aydın)',
      label: 'Sahibinden Aydın / Didim — iPhone 11+ (Son 3 Gün)',
      description: 'Aydın (9) ilinde Didim dahil son 3 günde eklenen Apple iPhone ilanları.',
      url: 'https://www.sahibinden.com/cep-telefonu-modeller-apple?address_city=9&date=3days&pagingSize=50&sorting=date_desc',
      freshness: 'Son 3 gün',
    },
    {
      id: 'sh-ps5-izmir',
      platform: 'sahibinden',
      category: 'playstation',
      cityLabel: 'İzmir',
      label: 'Sahibinden İzmir — PlayStation 5 (Son 3 Gün)',
      description: 'İzmir (35) ilinde son 3 günde eklenen PS5 / PS5 Slim / PS5 Pro ilanları.',
      url: 'https://www.sahibinden.com/kelime-ile-arama?query_text=playstation+5&address_city=35&date=3days&pagingSize=50&sorting=date_desc',
      freshness: 'Son 3 gün',
    },
    {
      id: 'sh-ps5-didim',
      platform: 'sahibinden',
      category: 'playstation',
      cityLabel: 'Didim (Aydın)',
      label: 'Sahibinden Aydın / Didim — PlayStation 5 (Son 3 Gün)',
      description: 'Aydın (9) ilinde Didim dahil son 3 günde eklenen PS5 ilanları.',
      url: 'https://www.sahibinden.com/kelime-ile-arama?query_text=playstation+5&address_city=9&date=3days&pagingSize=50&sorting=date_desc',
      freshness: 'Son 3 gün',
    },
    {
      id: 'sh-pc-izmir',
      platform: 'sahibinden',
      category: 'bilgisayar',
      cityLabel: 'İzmir',
      label: 'Sahibinden İzmir — Laptop / Bilgisayar (Son 3 Gün)',
      description: 'İzmir (35) ilinde son 3 günde eklenen Dizüstü Bilgisayar / Notebook ve MacBook ilanları.',
      url: 'https://www.sahibinden.com/bilgisayar-dizustu-notebook?address_city=35&date=3days&pagingSize=50&sorting=date_desc',
      freshness: 'Son 3 gün',
    },
    {
      id: 'sh-pc-didim',
      platform: 'sahibinden',
      category: 'bilgisayar',
      cityLabel: 'Didim (Aydın)',
      label: 'Sahibinden Aydın / Didim — Laptop / Bilgisayar (Son 3 Gün)',
      description: 'Aydın (9) ilinde Didim dahil son 3 günde eklenen Dizüstü Bilgisayar / Laptop ilanları.',
      url: 'https://www.sahibinden.com/bilgisayar-dizustu-notebook?address_city=9&date=3days&pagingSize=50&sorting=date_desc',
      freshness: 'Son 3 gün',
    },
    // Letgo — Doğrulanmış gerçek kategori ID’leri (c15001, c15097, c15020)
    // Opera Köprüsü v1.9 şehir çerezini (İzmir=35 / Didim=9) otomatik ayarlayarak açar.
    {
      id: 'lg-tel-izmir',
      platform: 'letgo',
      category: 'telefon',
      cityLabel: 'Sadece İzmir',
      label: 'Letgo İzmir — iPhone 11+',
      description: 'Gerçek kategori (c15001): İzmir konumu çerezle kilitlenir ve en yeni iPhone ilanları taranır.',
      url: 'https://www.letgo.com/iphone-ios-telefon_c15001',
      freshness: 'En yeni',
    },
    {
      id: 'lg-ps5-izmir',
      platform: 'letgo',
      category: 'playstation',
      cityLabel: 'Sadece İzmir',
      label: 'Letgo İzmir — PlayStation 5',
      description: 'Gerçek kategori araması (c15097): İzmir konumu seçilip PS5 ilanları (kol/oyun hariç) taranır.',
      url: 'https://www.letgo.com/arama?category_id=15097&query_text=ps5&isSearchCall=true',
      freshness: 'En yeni',
    },
    {
      id: 'lg-pc-izmir',
      platform: 'letgo',
      category: 'bilgisayar',
      cityLabel: 'Sadece İzmir',
      label: 'Letgo İzmir — Laptop / Bilgisayar',
      description: 'Gerçek kategori (c15020): İzmir konumu seçilip Dizüstü Bilgisayar / MacBook ilanları çekilir.',
      url: 'https://www.letgo.com/dizustu-bilgisayar_c15020',
      freshness: 'En yeni',
    },
    {
      id: 'lg-tel-didim',
      platform: 'letgo',
      category: 'telefon',
      cityLabel: 'Sadece Didim',
      label: 'Letgo Didim — iPhone 11+',
      description: 'Ayrı tarama (c15001): Didim/Aydın konumu seçilip en yeni iPhone ilanları taranır.',
      url: 'https://www.letgo.com/iphone-ios-telefon_c15001',
      freshness: 'En yeni',
    },
    {
      id: 'lg-ps5-didim',
      platform: 'letgo',
      category: 'playstation',
      cityLabel: 'Sadece Didim',
      label: 'Letgo Didim — PlayStation 5',
      description: 'Ayrı tarama (c15097): Didim/Aydın konumu seçilip PS5 konsol ilanları çekilir.',
      url: 'https://www.letgo.com/arama?category_id=15097&query_text=ps5&isSearchCall=true',
      freshness: 'En yeni',
    },
    {
      id: 'lg-pc-didim',
      platform: 'letgo',
      category: 'bilgisayar',
      cityLabel: 'Sadece Didim',
      label: 'Letgo Didim — Laptop / Bilgisayar',
      description: 'Ayrı tarama (c15020): Didim/Aydın konumu seçilip Dizüstü Bilgisayar / Laptop ilanları çekilir.',
      url: 'https://www.letgo.com/dizustu-bilgisayar_c15020',
      freshness: 'En yeni',
    },
  ];
}

export function resolveElectronicsListingUrl(item: ElectronicsListing): string {
  if (item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl)) {
    return item.sourceUrl;
  }
  const q = encodeURIComponent(`${item.brandModel} ${item.city}`);
  if (item.platform === 'letgo') {
    return `https://www.letgo.com/arama?query_text=${encodeURIComponent(item.brandModel)}&isSearchCall=true`;
  }
  return `https://www.sahibinden.com/kelime-ile-arama?query_text=${q}&date=3days&sorting=date_desc`;
}
