import type {
  AnalyzedListing,
  ListingInput,
  PlatformId,
  RadarPreferences,
} from '../types/radar.ts';
import {
  detectPlatformFromInput,
  getDiscontinuedOrFakeYearReason,
  hasElectricVehicleSignal,
  hasHeavyDamageSignal,
  hasLowMileageSignal,
  hasNonAutomobileSignal,
  hasSoldOrRemovedSignal,
  normalizeTurkish,
  resolveListingUrl,
  scoreListing,
} from './scoring.ts';
import { evaluateDealerEconomics } from './dealerEconomics.ts';

export interface PeerGroupStats {
  key: string;
  medianPrice: number;
  p25Price: number;
  p75Price: number;
  medianKm: number;
  count: number;
}

const KNOWN_MODELS: Array<{ key: string; label: string; base2015: number }> = [
  { key: 'clio', label: 'Renault Clio', base2015: 485000 },
  { key: 'symbol', label: 'Renault Symbol', base2015: 415000 },
  { key: 'megane', label: 'Renault Megane', base2015: 535000 },
  { key: 'fluence', label: 'Renault Fluence', base2015: 495000 },
  { key: 'kangoo', label: 'Renault Kangoo', base2015: 410000 },
  { key: 'egea', label: 'Fiat Egea', base2015: 475000 },
  { key: 'linea', label: 'Fiat Linea', base2015: 395000 },
  { key: 'punto', label: 'Fiat Punto', base2015: 385000 },
  { key: 'palio', label: 'Fiat Palio', base2015: 295000 },
  { key: 'albea', label: 'Fiat Albea', base2015: 310000 },
  { key: 'bravo', label: 'Fiat Bravo', base2015: 425000 },
  { key: 'doblo', label: 'Fiat Doblo', base2015: 430000 },
  { key: 'fiorino', label: 'Fiat Fiorino', base2015: 410000 },
  { key: 'i20', label: 'Hyundai i20', base2015: 470000 },
  { key: 'i30', label: 'Hyundai i30', base2015: 515000 },
  { key: 'getz', label: 'Hyundai Getz', base2015: 365000 },
  { key: 'accent', label: 'Hyundai Accent', base2015: 455000 },
  { key: 'era', label: 'Hyundai Accent Era', base2015: 395000 },
  { key: 'fiesta', label: 'Ford Fiesta', base2015: 455000 },
  { key: 'focus', label: 'Ford Focus', base2015: 530000 },
  { key: 'fusion', label: 'Ford Fusion', base2015: 375000 },
  { key: 'polo', label: 'Volkswagen Polo', base2015: 515000 },
  { key: 'golf', label: 'Volkswagen Golf', base2015: 560000 },
  { key: 'jetta', label: 'Volkswagen Jetta', base2015: 550000 },
  { key: 'corsa', label: 'Opel Corsa', base2015: 435000 },
  { key: 'astra', label: 'Opel Astra', base2015: 510000 },
  { key: 'meriva', label: 'Opel Meriva', base2015: 415000 },
  { key: '301', label: 'Peugeot 301', base2015: 415000 },
  { key: '206', label: 'Peugeot 206', base2015: 310000 },
  { key: '207', label: 'Peugeot 207', base2015: 365000 },
  { key: '208', label: 'Peugeot 208', base2015: 445000 },
  { key: '307', label: 'Peugeot 307', base2015: 345000 },
  { key: '308', label: 'Peugeot 308', base2015: 475000 },
  { key: 'c-elysee', label: 'Citroen C-Elysee', base2015: 410000 },
  { key: 'c3', label: 'Citroen C3', base2015: 405000 },
  { key: 'c4', label: 'Citroen C4', base2015: 455000 },
  { key: 'sandero', label: 'Dacia Sandero', base2015: 425000 },
  { key: 'logan', label: 'Dacia Logan', base2015: 365000 },
  { key: 'lodgy', label: 'Dacia Lodgy', base2015: 455000 },
  { key: 'fabia', label: 'Skoda Fabia', base2015: 465000 },
  { key: 'octavia', label: 'Skoda Octavia', base2015: 545000 },
  { key: 'rio', label: 'Kia Rio', base2015: 445000 },
  { key: 'ceed', label: 'Kia Ceed', base2015: 495000 },
  { key: 'yaris', label: 'Toyota Yaris', base2015: 505000 },
  { key: 'corolla', label: 'Toyota Corolla', base2015: 545000 },
  { key: 'auris', label: 'Toyota Auris', base2015: 535000 },
  { key: 'civic', label: 'Honda Civic', base2015: 530000 },
  { key: 'jazz', label: 'Honda Jazz', base2015: 465000 },
  { key: 'ibiza', label: 'Seat Ibiza', base2015: 460000 },
  { key: 'leon', label: 'Seat Leon', base2015: 545000 },
  { key: 'micra', label: 'Nissan Micra', base2015: 445000 },
  { key: 'aveo', label: 'Chevrolet Aveo', base2015: 375000 },
  { key: 'cruze', label: 'Chevrolet Cruze', base2015: 445000 },
];

export function extractModelKey(brandModelOrTitle: string): string {
  const norm = normalizeTurkish(brandModelOrTitle);
  for (const m of KNOWN_MODELS) {
    if (norm.includes(normalizeTurkish(m.key))) {
      return m.key;
    }
  }
  const tokens = norm
    .replace(/\b(199\d|20[0-2]\d)\b/g, ' ')
    .split(' ')
    .filter((t) => t.length >= 2);
  return tokens.slice(0, 2).join('_') || 'diger';
}

export function estimateBaselineMarketValue(
  brandModelOrTitle: string,
  year: number,
  mileageKm: number
): number {
  const norm = normalizeTurkish(brandModelOrTitle);
  const matched = KNOWN_MODELS.find((m) => norm.includes(normalizeTurkish(m.key)));
  const base2015 = matched ? matched.base2015 : 440000;
  const yearFactor = 1 + (year - 2015) * 0.055;
  const kmDelta = (mileageKm - 150000) / 10000;
  const kmFactor = Math.max(0.72, Math.min(1.18, 1 - kmDelta * 0.012));
  return Math.round((base2015 * yearFactor * kmFactor) / 1000) * 1000;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo));
}

export function buildPeerKey(brandModelOrTitle: string, year: number): string {
  const modelKey = extractModelKey(brandModelOrTitle);
  // Group into 2-year age buckets (e.g. 2014-2015, 2016-2017) for robust peer sizes
  const bucket = Math.floor(year / 2) * 2;
  return `${modelKey}__${bucket}`;
}

export function computeMarketBenchmarks(
  listings: Array<
    Pick<ListingInput, 'brandModel' | 'title' | 'year' | 'price' | 'heavyDamage'> & {
      mileageKm?: number;
    }
  >
): Map<string, PeerGroupStats> {
  const groups = new Map<string, { prices: number[]; kms: number[] }>();

  for (const item of listings) {
    if (
      item.heavyDamage ||
      item.price <= 50000 ||
      hasLowMileageSignal(item.mileageKm) ||
      Boolean(getDiscontinuedOrFakeYearReason(item))
    ) {
      continue;
    }
    const key = buildPeerKey(item.brandModel || item.title, item.year);
    const entry = groups.get(key) ?? { prices: [], kms: [] };
    entry.prices.push(item.price);
    if (typeof item.mileageKm === 'number' && item.mileageKm > 0) {
      entry.kms.push(item.mileageKm);
    }
    groups.set(key, entry);
  }

  const stats = new Map<string, PeerGroupStats>();
  for (const [key, entry] of groups.entries()) {
    const sorted = [...entry.prices].sort((a, b) => a - b);
    const sortedKm = [...entry.kms].sort((a, b) => a - b);
    stats.set(key, {
      key,
      medianPrice: percentile(sorted, 0.5),
      p25Price: percentile(sorted, 0.25),
      p75Price: percentile(sorted, 0.75),
      medianKm: sortedKm.length > 0 ? percentile(sortedKm, 0.5) : 160000,
      count: sorted.length,
    });
  }
  return stats;
}

export function applyBenchmarksAndRescore(
  listings: AnalyzedListing[],
  prefs: RadarPreferences
): AnalyzedListing[] {
  const stats = computeMarketBenchmarks(listings);

  return listings.map((car) => {
    const key = buildPeerKey(car.brandModel || car.title, car.year);
    const peer = stats.get(key);
    const baseline = estimateBaselineMarketValue(
      car.brandModel || car.title,
      car.year,
      car.mileageKm
    );

    let learnedMarket = car.estimatedMarketValue > 0 ? car.estimatedMarketValue : baseline;
    if (peer && peer.count >= 3) {
      // Adjust real peer median by mileage delta relative to peer median KM
      const kmDelta = (car.mileageKm - peer.medianKm) / 10000;
      const kmAdjFactor = Math.max(0.82, Math.min(1.2, 1 - kmDelta * 0.011));
      const kmAdjustedPeerMedian = peer.medianPrice * kmAdjFactor;

      const peerWeight = peer.count >= 10 ? 0.9 : peer.count >= 6 ? 0.85 : 0.65;
      learnedMarket =
        Math.round(
          (kmAdjustedPeerMedian * peerWeight + baseline * (1 - peerWeight)) / 1000
        ) * 1000;
    } else if (car.estimatedMarketValue <= 0) {
      learnedMarket = baseline;
    }

    const updatedInput: ListingInput = {
      ...car,
      estimatedMarketValue: learnedMarket,
    };

    const { distanceKm, breakdown } = scoreListing(updatedInput, prefs);
    const dealerAnalysis = evaluateDealerEconomics(updatedInput, prefs);
    return {
      ...car,
      estimatedMarketValue: learnedMarket,
      distanceKm,
      scoreTotal: breakdown.total,
      scoreBreakdown: breakdown,
      dealerAnalysis,
      peerCount: peer?.count ?? 1,
      peerMedianPrice: peer?.medianPrice ?? learnedMarket,
      peerKmMedian: peer?.medianKm ?? car.mileageKm,
      peersChecked: car.peersChecked,
      peersCheckedAtIso: car.peersCheckedAtIso,
    };
  });
}

export interface NearestPeerResult {
  peers: AnalyzedListing[];
  totalMatchedCount: number;
  cheapestPeerPrice: number | null;
  medianPeerPrice: number | null;
  rankAmongPeers: number;
  diffFromCheapest: number | null;
  diffFromMedian: number | null;
  windowLabel: string;
}

export function findNearestPeers(
  target: Pick<AnalyzedListing, 'id' | 'listingNo' | 'brandModel' | 'title' | 'year' | 'mileageKm' | 'price'>,
  pool: AnalyzedListing[],
  maxResults = 8
): NearestPeerResult {
  const targetModel = extractModelKey(target.brandModel || target.title);

  const sameModelClean = pool.filter((item) => {
    if (item.id === target.id) return false;
    if (target.listingNo && item.listingNo && item.listingNo === target.listingNo) return false;
    if (item.heavyDamage || item.price <= 50000) return false;
    return extractModelKey(item.brandModel || item.title) === targetModel;
  });

  // Strict window first: ±2 model years & ±55.000 km
  let matched = sameModelClean.filter(
    (item) =>
      Math.abs(item.year - target.year) <= 2 &&
      Math.abs(item.mileageKm - target.mileageKm) <= 55000
  );
  let windowLabel = `±2 Yıl · ±55.000 km`;

  // Widen to ±3 model years & ±85.000 km if strict window has < 3 comparables
  if (matched.length < 3) {
    const wider = sameModelClean.filter(
      (item) =>
        Math.abs(item.year - target.year) <= 3 &&
        Math.abs(item.mileageKm - target.mileageKm) <= 85000
    );
    if (wider.length > matched.length) {
      matched = wider;
      windowLabel = `±3 Yıl · ±85.000 km`;
    }
  }

  const sortedByPrice = [...matched].sort((a, b) => a.price - b.price);
  if (sortedByPrice.length === 0) {
    return {
      peers: [],
      totalMatchedCount: 0,
      cheapestPeerPrice: null,
      medianPeerPrice: null,
      rankAmongPeers: 1,
      diffFromCheapest: null,
      diffFromMedian: null,
      windowLabel,
    };
  }

  const prices = sortedByPrice.map((p) => p.price);
  const cheapestPeerPrice = prices[0];
  const medianPeerPrice = percentile(prices, 0.5);
  const cheaperCount = sortedByPrice.filter((p) => p.price < target.price).length;

  return {
    peers: sortedByPrice.slice(0, maxResults),
    totalMatchedCount: sortedByPrice.length,
    cheapestPeerPrice,
    medianPeerPrice,
    rankAmongPeers: cheaperCount + 1,
    diffFromCheapest: target.price - cheapestPeerPrice,
    diffFromMedian: target.price - medianPeerPrice,
    windowLabel,
  };
}

export function extractListingNoFromUrlOrText(text: string): string | undefined {
  // Sahibinden: ...-1219482710/detay or /ilan/...-1219482710
  const shMatch = text.match(/sahibinden\.com\/[^\s|]*?-(\d{8,11})(?:\/detay|\b|\?)/i);
  if (shMatch) return shMatch[1];

  // Arabam: .../ilan/.../26894123 or arabam.com/ilan/26894123
  const arMatch = text.match(/arabam\.com\/ilan\/(?:[^\s|]*?\/)?(\d{7,10})(?:[?#\s|]|$)/i);
  if (arMatch) return arMatch[1];

  // Letgo: ...-iid-1698412345 or /item/...-123456
  const lgMatch = text.match(/(?:iid-|item\/[^\s|]*?-)(\d{6,12})/i);
  if (lgMatch) return lgMatch[1];

  // Explicit Turkish label: İlan No: 1219482710 or #1219482710
  const explicitMatch = text.match(/[İi]lan\s*(?:No|Numaras[ıi]|#)[:\s#-]*(\d{6,12})/i);
  if (explicitMatch) return explicitMatch[1];

  return undefined;
}

export interface ParseBulkOptions {
  poolRole?: 'target' | 'benchmark';
  detailPageUrl?: string;
  isDetailPage?: boolean;
}

/**
 * Deterministically parses copy-pasted search result dumps (50-2000+ listings at once)
 * from Sahibinden.com and Arabam.com search pages.
 */
export function parseBulkSearchText(
  rawBulkText: string,
  platformHint: PlatformId | 'auto' = 'auto',
  prefs?: RadarPreferences,
  options?: ParseBulkOptions
): AnalyzedListing[] {
  const detectedPlatform: PlatformId =
    platformHint !== 'auto'
      ? platformHint
      : detectPlatformFromInput(rawBulkText) === 'manuel'
        ? 'sahibinden'
        : detectPlatformFromInput(rawBulkText);
  if (detectedPlatform === 'letgo') return [];

  const lines = rawBulkText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 1);

  const chunks: string[] = [];
  let current: string[] = [];

  for (const line of lines) {
    const normLine = normalizeTurkish(line);
    const hasPrice =
      /(?:(\d{1,3}(?:[.,]\d{3})+|\d{6,8})(?:,\d{2})?\s*(?:TL|₺)|(?:TL|₺)\s*(\d{1,3}(?:[.,]\d{3})+|\d{6,8})(?:,\d{2})?)/i.test(
        line
      );
    const hasStructuredRow =
      (line.includes('\t') || line.includes('|')) && hasPrice;
    if (hasStructuredRow) {
      if (current.length > 0) {
        chunks.push(current.join(' | '));
        current = [];
      }
      chunks.push(line.replace(/\t+/g, ' | '));
      continue;
    }

    current.push(line);
    const joined = current.join(' ');
    const hasCityAfter = /(izmir|manisa|aydin|denizli|balikesir|istanbul|ankara|bursa|antalya|konya|adana|mugla|kocaeli|eskisehir|tekirdag)/.test(normLine);
    if (
      (hasCityAfter &&
        /(?:(\d{1,3}(?:[.,]\d{3})+|\d{6,8})(?:,\d{2})?\s*(?:TL|₺)|(?:TL|₺)\s*(\d{1,3}(?:[.,]\d{3})+|\d{6,8})(?:,\d{2})?)/i.test(
          joined
        )) ||
      (hasPrice && current.length >= 4) ||
      current.length >= 7
    ) {
      chunks.push(current.join(' | '));
      current = [];
    }
  }
  if (current.length > 0) {
    chunks.push(current.join(' | '));
  }

  // If this is a single vehicle detail page without structured rows, keep full text (up to 280 lines / 25k chars) so tramer & boya/değişen sections at bottom are never cut off
  const effectiveChunks =
    options?.isDetailPage
      ? [
          lines.length > 0
            ? lines.slice(0, 280).join(' | ')
            : rawBulkText.replace(/\s+/g, ' ').trim().slice(0, 25000),
        ]
      : chunks;

  const results: AnalyzedListing[] = [];
  const nowIso = new Date().toISOString();
  const seenKeys = new Set<string>();

  for (let i = 0; i < effectiveChunks.length; i++) {
    const block = effectiveChunks[i];
    if (
      hasSoldOrRemovedSignal(block) ||
      hasNonAutomobileSignal(block) ||
      hasElectricVehicleSignal(block)
    ) {
      continue;
    }

    const priceMatch = block.match(
      /(?:(\d{1,3}(?:[.,]\d{3})+|\d{6,8})(?:,\d{2})?\s*(?:TL|₺)|(?:TL|₺)\s*(\d{1,3}(?:[.,]\d{3})+|\d{6,8})(?:,\d{2})?)/i
    );
    if (!priceMatch) continue;

    const priceStr = priceMatch[1] || priceMatch[2];
    const price = parseInt(priceStr.replace(/[.,]/g, ''), 10);
    if (price < 100000 || price > 5000000) continue;

    // Filter extreme promoted/sponsored out-of-budget ads in target search scans
    if (
      prefs &&
      options?.poolRole !== 'benchmark' &&
      !options?.isDetailPage &&
      price > Math.max(prefs.maxPrice * 1.5, 950000)
    ) {
      continue;
    }

    const detailYearMatch = block.match(/(?:Y[ıi]l[ıi]?|Model\s*Y[ıi]l[ıi])\s*[:|\s]+\s*(19[7-9]\d|20[0-2]\d)\b/i);
    const yearMatch = detailYearMatch || block.match(/\b(19[7-9]\d|20[0-2]\d)\b/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : 2014;

    const isLikelyYearNum = (val: number) => val >= 1970 && val <= 2027;
    const detailKmMatch = block.match(/(?:KM|Kilometre)\s*[:|\s]+\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,6})\b/i);
    const kmMatch = detailKmMatch || block.match(/(\d{1,3}(?:[.,]\d{3})+|\d{4,6})\s*km/i);
    let mileageKm = kmMatch ? parseInt(kmMatch[1].replace(/[.,]/g, ''), 10) : 0;
    if (isLikelyYearNum(mileageKm)) mileageKm = 0;

    if (mileageKm === 0) {
      // Handle Arabam table bare KM cells (e.g. " | 145.000 | ") without "km" suffix
      const bareKmSegment = block
        .split('|')
        .map((s) => s.trim())
        .find((s) => /^\d{2,3}\.\d{3}$/.test(s) && !/TL|₺/i.test(s));
      if (bareKmSegment) {
        const parsedBare = parseInt(bareKmSegment.replace(/\./g, ''), 10);
        if (parsedBare >= 10000 && parsedBare <= 650000) {
          mileageKm = parsedBare;
        }
      }
    }
    if (mileageKm === 0) mileageKm = 160000;

    // Exclude < 70.000 km vehicles and fake/impossible/discontinued model years
    if (hasLowMileageSignal(mileageKm)) continue;
    if (getDiscontinuedOrFakeYearReason({ title: block.slice(0, 160), brandModel: '', year, price })) {
      continue;
    }

    const textWithoutUrls = block.replace(/https?:\/\/[^\s|]+/gi, ' ');
    if (/letgo\.com/i.test(block)) continue;
    const norm = normalizeTurkish(textWithoutUrls);
    const pageUrlLower = (options?.detailPageUrl || '').toLowerCase();
    let city = options?.poolRole === 'benchmark' ? 'Türkiye Geneli' : 'İzmir';
    if (pageUrlLower.includes('/manisa')) city = 'Manisa';
    else if (pageUrlLower.includes('/aydin')) city = 'Aydın';
    else if (pageUrlLower.includes('/denizli')) city = 'Denizli';
    else if (pageUrlLower.includes('/balikesir')) city = 'Balıkesir';
    else if (pageUrlLower.includes('/izmir')) city = 'İzmir';

    if (norm.includes('manisa')) city = 'Manisa';
    else if (norm.includes('aydin')) city = 'Aydın';
    else if (norm.includes('denizli')) city = 'Denizli';
    else if (norm.includes('balikesir')) city = 'Balıkesir';
    else if (norm.includes('istanbul')) city = 'İstanbul';
    else if (norm.includes('ankara')) city = 'Ankara';
    else if (norm.includes('bursa')) city = 'Bursa';
    else if (norm.includes('antalya')) city = 'Antalya';
    else if (norm.includes('mugla')) city = 'Muğla';
    else if (norm.includes('izmir')) city = 'İzmir';

    const heavyDamage = hasHeavyDamageSignal(block);
    const listingNo =
      extractListingNoFromUrlOrText(block) ||
      (options?.detailPageUrl ? extractListingNoFromUrlOrText(options.detailPageUrl) : undefined);

    const allUrls = block.match(/https?:\/\/[^\s|]+/gi) || [];
    const directUrl =
      allUrls.find((u) => /\/ilan\/|\/detay|\/item\//i.test(u)) ||
      (options?.isDetailPage ? options.detailPageUrl : undefined) ||
      allUrls[0] ||
      '';

    let daysAgo = 1;
    let listingDateStr = 'Son 3 gün';
    if (
      norm.includes('bugun') ||
      norm.includes('saat') ||
      norm.includes('dakika') ||
      norm.includes('18 aralik') ||
      /\byeni\b/.test(norm)
    ) {
      daysAgo = 0;
      listingDateStr = 'Bugün';
    } else if (norm.includes('dun')) {
      daysAgo = 1;
      listingDateStr = 'Dün';
    } else {
      const dm = norm.match(/(\d+)\s*gun/);
      if (dm) {
        daysAgo = parseInt(dm[1], 10);
        listingDateStr = `${daysAgo} gün önce`;
      }
    }

    const tramerMatch = block.match(
      /(?:tramer|hasar\s*kayd[ıi])[^\d]{0,24}(\d{1,3}(?:[.,]\d{3})+|\d{3,6})\s*(?:TL|₺)?/i
    );
    const tramerAmount = tramerMatch
      ? parseInt(tramerMatch[1].replace(/[.,]/g, ''), 10)
      : 0;
    const replacedMatch =
      block.match(/(\d+)\s*(?:par[çc]a\s*)?de[ğg]i[şs]en/i) ||
      block.match(/de[ğg]i[şs]en\s*(?:par[çc]a)?\s*[:|\s]+\s*(\d+)/i);
    const paintedMatch =
      block.match(/(\d+)\s*(?:par[çc]a\s*)?boya(?:l[ıi])?/i) ||
      block.match(/boyal[ıi]\s*(?:par[çc]a)?\s*[:|\s]+\s*(\d+)/i);

    const segments = block
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    const titleCandidate =
      segments.find(
        (s) =>
          s.length >= 6 &&
          !/^https?:\/\//i.test(s) &&
          !/^\d{1,3}(?:[.,]\d{3})+\s*TL/i.test(s) &&
          !/^\d+\s*km$/i.test(s)
      ) || `${year} Otomobil İlanı`;

    const modelKey = extractModelKey(`${titleCandidate} ${block}`);
    const known = KNOWN_MODELS.find((m) => m.key === modelKey);
    const brandModel = known ? known.label : titleCandidate.slice(0, 48);

    const dedupeKey = listingNo
      ? `${detectedPlatform}:${listingNo}`
      : `${detectedPlatform}:${normalizeTurkish(brandModel)}:${year}:${price}:${mileageKm}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const estimatedMarketValue = estimateBaselineMarketValue(
      brandModel,
      year,
      mileageKm
    );

    const resolvedUrl = resolveListingUrl({
      platform: detectedPlatform,
      sourceUrl: directUrl,
      listingNo,
      brandModel,
      title: titleCandidate.slice(0, 180),
    });

    const input: ListingInput = {
      platform: detectedPlatform,
      listingNo,
      sourceUrl: resolvedUrl,
      title: titleCandidate.slice(0, 180),
      brandModel,
      year,
      price,
      estimatedMarketValue,
      estimatedExpense: 8000,
      mileageKm,
      fuelType:
        norm.includes('hibrit') || norm.includes('hybrid')
          ? 'Hibrit'
          : norm.includes('dizel') ||
              norm.includes('dci') ||
              norm.includes('tdci') ||
              norm.includes('multijet') ||
              norm.includes('tdi') ||
              norm.includes('crdi') ||
              norm.includes('hdi')
            ? 'Dizel'
            : norm.includes('lpg')
              ? 'Benzin & LPG'
              : 'Benzin',
      transmission:
        norm.includes('otomatik') ||
        norm.includes('dsg') ||
        norm.includes('edc') ||
        norm.includes('triptonik')
          ? 'Otomatik'
          : 'Manuel',
      city,
      district: 'Merkez',
      listingDateStr,
      daysAgo,
      heavyDamage,
      tramerAmount,
      paintedPartsCount: paintedMatch ? parseInt(paintedMatch[1], 10) : 0,
      replacedPartsCount: replacedMatch ? parseInt(replacedMatch[1], 10) : 0,
      damageSummary: heavyDamage
        ? 'İlan metninde ağır hasar / pert sinyali tespit edildi.'
        : options?.isDetailPage
          ? `İlan sayfasından çekildi${tramerAmount > 0 ? ` · Tramer: ${tramerAmount.toLocaleString('tr-TR')} TL` : ' · Ağır hasar belirtilmedi'}.`
          : 'Toplu taramadan alındı — detay için "İlana Git" açtığınızda Opera iç veriyi günceller.',
      expenseSummary: 'Standart periyodik bakım payı (~8.000 TL) varsayıldı.',
      verdict: heavyDamage
        ? 'Ağır hasar riski nedeniyle elendi.'
        : options?.poolRole === 'benchmark'
          ? 'Emsal / muadil havuzu için eklendi ve piyasa medyanına katıldı.'
          : 'Ege havuzuna eklendi, emsal muadillerle karşılaştırılarak F/P skoru hesaplandı.',
      pros: [],
      cons: [],
      rawDetailsFetched: Boolean(options?.isDetailPage),
    };

    const usedPrefs = prefs ?? {
      baseCity: 'İzmir',
      targetCities: ['İzmir', 'Manisa', 'Aydın', 'Denizli', 'Balıkesir'],
      minPrice: 250000,
      maxPrice: 550000,
      maxDaysOld: 3,
      excludeHeavyDamage: true,
      weights: { price: 30, damage: 25, mileage: 20, expense: 15, distance: 10 },
    };

    const { distanceKm, breakdown } = scoreListing(input, usedPrefs);
    results.push({
      ...input,
      id: `bulk-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      distanceKm,
      scoreTotal: breakdown.total,
      scoreBreakdown: breakdown,
      poolRole: options?.poolRole ?? 'target',
      watchStatus: breakdown.disqualifiedReason ? 'elendi' : 'yeni',
      personalNote: listingNo ? `İlan No: #${listingNo}` : '',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    });
  }

  return applyBenchmarksAndRescore(results, prefs ?? {
    baseCity: 'İzmir',
    targetCities: ['İzmir', 'Manisa', 'Aydın', 'Denizli', 'Balıkesir'],
    minPrice: 250000,
    maxPrice: 550000,
    maxDaysOld: 3,
    excludeHeavyDamage: true,
    weights: { price: 30, damage: 25, mileage: 20, expense: 15, distance: 10 },
  });
}
