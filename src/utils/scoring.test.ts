import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendListingVisitNote,
  buildPlatformSearchLinks,
  calculateDistanceKm,
  DEFAULT_PREFERENCES,
  detectPlatformFromInput,
  hasElectricVehicleSignal,
  hasHeavyDamageSignal,
  hasNonAutomobileSignal,
  hasSoldOrRemovedSignal,
  isDirectListingUrl,
  isExcludedNonTargetVehicle,
  isSyntheticOrTestListing,
  normalizeWeights,
  parseListingHeuristic,
  resolveListingUrl,
  scoreListing,
} from './scoring';
import type { ListingInput } from '../types/radar';

const cleanBaseCar: ListingInput = {
  platform: 'arabam',
  sourceUrl: 'https://www.arabam.com/ilan/test-123',
  title: '2015 Renault Clio 1.5 dCi Touch Hatasız',
  brandModel: 'Renault Clio 1.5 dCi',
  year: 2015,
  price: 445000,
  estimatedMarketValue: 495000,
  estimatedExpense: 8000,
  mileageKm: 138000,
  fuelType: 'Dizel',
  transmission: 'Manuel',
  city: 'İzmir',
  district: 'Bornova',
  listingDateStr: '1 gün önce',
  daysAgo: 1,
  heavyDamage: false,
  tramerAmount: 4500,
  paintedPartsCount: 2,
  replacedPartsCount: 0,
  damageSummary: '2 parça yüzeysel boya, 4.500 TL tramer, şase/podye orijinal.',
  expenseSummary: 'Periyodik yağ-filtre bakımı ve ön balata (~8.000 TL).',
  verdict: 'Fiyat/performans açısından güçlü seçenek.',
  pros: ['Piyasanın altında', 'Düşük tramer', 'Yakın konum'],
  cons: ['2 parça boya mevcut'],
};

test('normalizeWeights always sums to 100', () => {
  const w = normalizeWeights({
    price: 60,
    damage: 50,
    mileage: 40,
    expense: 30,
    distance: 20,
  });
  assert.equal(w.price + w.damage + w.mileage + w.expense + w.distance, 100);
});

test('hasHeavyDamageSignal catches heavy damage while ignoring explicit negations', () => {
  assert.equal(hasHeavyDamageSignal('Ağır hasar kaydı yoktur, değişensiz'), false);
  assert.equal(hasHeavyDamageSignal('Araçta ağır hasar kaydı kesinlikle yoktur, temiz'), false);
  assert.equal(hasHeavyDamageSignal('Ağır hasar ve pert kaydı bulunmamaktadır'), false);
  assert.equal(hasHeavyDamageSignal('İlan sayfasından çekildi · Ağır hasar belirtilmedi.'), false);
  assert.equal(hasHeavyDamageSignal('Araçta ağır hasar kayıtlıdır'), true);
  assert.equal(hasHeavyDamageSignal('Pert kaydı mevcut şase işlemli'), true);
});

test('hasSoldOrRemovedSignal detects sold or removed listings without flagging satilik', () => {
  assert.equal(hasSoldOrRemovedSignal('Bu ilan yayından kaldırıldı'), true);
  assert.equal(hasSoldOrRemovedSignal('Araç satıldı ilginize teşekkürler'), true);
  assert.equal(hasSoldOrRemovedSignal('Kapora alındı opsiyonlandı'), true);
  assert.equal(hasSoldOrRemovedSignal('Sahibinden satılık temiz 2016 Renault Clio'), false);
});

test('scoreListing ranks clean affordable nearby car high and computes netCost', () => {
  const res = scoreListing(cleanBaseCar, DEFAULT_PREFERENCES, 2026);
  assert.equal(res.breakdown.eligible, true);
  assert.equal(res.breakdown.netCost, 453000);
  assert.ok(res.breakdown.total >= 78 && res.breakdown.total <= 98);
  assert.equal(res.breakdown.disqualifiedReason, null);
});

test('scoreListing disqualifies heavy damage car and caps score', () => {
  const heavyCar: ListingInput = {
    ...cleanBaseCar,
    heavyDamage: true,
    damageSummary: 'Ağır hasar kayıtlı, airbag açmış',
  };
  const res = scoreListing(heavyCar, DEFAULT_PREFERENCES, 2026);
  assert.equal(res.breakdown.eligible, false);
  assert.ok(res.breakdown.total <= 28);
  assert.ok(res.breakdown.disqualifiedReason !== null);
});

test('calculateDistanceKm computes realistic Aegean distances from Izmir', () => {
  const bornova = calculateDistanceKm('İzmir', 'İzmir', 'Bornova');
  const manisa = calculateDistanceKm('İzmir', 'Manisa', 'Turgutlu');
  const denizli = calculateDistanceKm('İzmir', 'Denizli', 'Pamukkale');
  assert.ok(bornova < 25);
  assert.ok(manisa > 30 && manisa < 90);
  assert.ok(denizli > 150 && denizli < 260);
});

test('detectPlatformFromInput and parseListingHeuristic handle arabam and letgo', () => {
  assert.equal(
    detectPlatformFromInput('https://www.arabam.com/ilan/galeriden-satilik/fiat-egea'),
    'arabam'
  );
  assert.equal(
    detectPlatformFromInput('letgo uygulamasında gördüğüm ilan 2013 Polo'),
    'letgo'
  );

  const parsed = parseListingHeuristic(
    '2014 Hyundai i20 1.4 CRDi Jump\n425.000 TL\n156.000 km\nManisa / Turgutlu\nTramer 6.500 TL, 1 parça değişen, 2 parça boya. Ağır hasar kaydı yoktur. Dün yayınlandı.'
  );
  assert.equal(parsed.price, 425000);
  assert.equal(parsed.mileageKm, 156000);
  assert.equal(parsed.year, 2014);
  assert.equal(parsed.city, 'Manisa');
  assert.equal(parsed.tramerAmount, 6500);
  assert.equal(parsed.replacedPartsCount, 1);
  assert.equal(parsed.paintedPartsCount, 2);
  assert.equal(parsed.heavyDamage, false);
  assert.equal(parsed.daysAgo, 1);
});

test('buildPlatformSearchLinks returns links for sahibinden and arabam (city+24h) without letgo', () => {
  const links = buildPlatformSearchLinks(DEFAULT_PREFERENCES);
  assert.equal(links.length, 2);
  assert.ok(links[0].url.includes('sahibinden.com'));
  assert.ok(links[0].url.includes('address_city=35'));
  assert.ok(links[1].url.includes('arabam.com/ikinci-el/otomobil/izmir'));
  assert.ok(links[1].url.includes('days=1'));
  assert.ok(links.every((l) => l.platform !== 'letgo'));
});

test('resolveListingUrl resolves direct links and upgrades search fallback to direct listingNo path', () => {
  assert.equal(
    resolveListingUrl({
      platform: 'sahibinden',
      sourceUrl: 'https://www.sahibinden.com/ilan/vasita-otomobil-clio-1219482710/detay',
      listingNo: '1219482710',
      brandModel: 'Renault Clio',
      title: 'Renault Clio',
    }),
    'https://www.sahibinden.com/ilan/vasita-otomobil-clio-1219482710/detay'
  );

  assert.equal(
    resolveListingUrl({
      platform: 'sahibinden',
      sourceUrl: 'https://www.sahibinden.com/kelime-ile-arama?query_text=1219482710',
      listingNo: '1219482710',
      brandModel: 'Renault Clio',
      title: 'Renault Clio',
    }),
    'https://www.sahibinden.com/ilan/vasita-otomobil-1219482710/detay'
  );

  assert.equal(
    resolveListingUrl({
      platform: 'arabam',
      sourceUrl: '',
      listingNo: '26894123',
      brandModel: 'Fiat Egea',
      title: 'Fiat Egea',
    }),
    'https://www.arabam.com/ilan/26894123'
  );
});

test('appendListingVisitNote records listingNo without duplicating existing entry', () => {
  const fixedDate = new Date('2026-12-18T10:30:00Z');
  const note1 = appendListingVisitNote('', '1219482710', fixedDate);
  assert.ok(note1.includes('#1219482710'));
  assert.ok(note1.includes('İlana gidildi'));

  const note2 = appendListingVisitNote(note1, '1219482710', fixedDate);
  assert.equal(note1, note2);

  const note3 = appendListingVisitNote('Satıcıyla görüşüldü', '1219482710', fixedDate);
  assert.ok(note3.includes('#1219482710'));
  assert.ok(note3.includes('Satıcıyla görüşüldü'));
});

test('isSyntheticOrTestListing identifies seed and -ornek- test listings while keeping real listings', () => {
  assert.equal(
    isSyntheticOrTestListing({
      id: 'seed-1',
      isSeed: true,
      sourceUrl: 'https://www.sahibinden.com/ilan/vasita-otomobil-renault-clio-ornek-1',
    }),
    true
  );
  assert.equal(
    isSyntheticOrTestListing({
      id: 'user-real-1',
      isSeed: false,
      listingNo: '1219482710',
      sourceUrl: 'https://www.sahibinden.com/ilan/vasita-otomobil-renault-clio-1219482710/detay',
    }),
    false
  );
});

import { buildComparableSearchLinks } from './scoring';

test('buildComparableSearchLinks builds lowest-price nearby year & KM links for Sahibinden and Arabam', () => {
  const res = buildComparableSearchLinks(
    {
      brandModel: 'Renault Clio 1.5 dCi',
      title: '2016 Renault Clio 1.5 dCi Touch',
      year: 2016,
      mileageKm: 135000,
    },
    { excludeHeavyDamage: true }
  );
  assert.equal(res.yearMin, 2015);
  assert.equal(res.yearMax, 2017);
  assert.equal(res.kmMin, 100000);
  assert.equal(res.kmMax, 180000);
  assert.ok(res.sahibindenUrl.includes('sorting=price_asc'));
  assert.ok(res.sahibindenUrl.includes('a116446=false'));
  assert.ok(res.arabamUrl.includes('sort=price.asc'));
  assert.ok(res.arabamUrl.includes('minYear=2015'));
});

test('EV and non-car exclusions reject Volta/Ami/Zoe/lastik while allowing normal Benzin/Dizel/Hibrit cars', () => {
  assert.equal(hasElectricVehicleSignal('2024 Volta EV2 Elektrikli Araba'), true);
  assert.equal(hasElectricVehicleSignal('2023 Citroen AMI Peps'), true);
  assert.equal(hasElectricVehicleSignal('Renault Zoe 2021', 'Elektrik'), true);
  assert.equal(hasElectricVehicleSignal('2016 Renault Clio 1.5 dCi', 'Dizel'), false);
  assert.equal(hasElectricVehicleSignal('2020 Toyota Corolla 1.8 Hybrid', 'Hibrit'), false);

  assert.equal(hasNonAutomobileSignal('4 Adet Kış Lastiği Oto Lastik 205/55/16'), true);
  assert.equal(hasNonAutomobileSignal('Trink Sat! Hemen Sat Nakit'), true);
  assert.equal(hasNonAutomobileSignal('2017 Fiat Egea 1.3 Multijet Hatasız'), false);

  assert.equal(
    isExcludedNonTargetVehicle({ title: 'Volta EV2', brandModel: 'Volta EV2', fuelType: 'Elektrik' }),
    true
  );
  assert.equal(
    isExcludedNonTargetVehicle({ title: '2016 Renault Clio 1.5 dCi', brandModel: 'Renault Clio', fuelType: 'Dizel' }),
    false
  );

  const evScore = scoreListing(
    { ...cleanBaseCar, title: '2024 Volta EV2 Elektrikli', brandModel: 'Volta EV2', fuelType: 'Elektrik' },
    DEFAULT_PREFERENCES,
    2026
  );
  assert.equal(evScore.breakdown.eligible, false);
  assert.ok(evScore.breakdown.disqualifiedReason !== null);

  assert.equal(
    isDirectListingUrl('https://www.sahibinden.com/ilan/vasita-otomobil-renault-megane-1219482710/detay'),
    true
  );
});

test('sanity filters reject letgo, <70k km, fake 2024+ years, pre-2000, discontinued classics, and Reeder EVs while allowing valid cars', () => {
  // Letgo rejected
  assert.equal(
    isExcludedNonTargetVehicle({
      platform: 'letgo',
      title: '2016 Renault Clio 1.5 dCi',
      brandModel: 'Renault Clio',
      year: 2016,
      price: 450000,
      mileageKm: 138000,
    }),
    true
  );

  // < 70,000 km and year-as-km values rejected
  assert.equal(
    isExcludedNonTargetVehicle({
      platform: 'arabam',
      title: '2013 Opel Astra 1.3 CDTI',
      brandModel: 'Opel Astra',
      year: 2013,
      price: 460000,
      mileageKm: 36000,
    }),
    true
  );
  assert.equal(
    isExcludedNonTargetVehicle({
      platform: 'arabam',
      title: '2011 Fiat Linea 1.3 Multijet',
      brandModel: 'Fiat Linea',
      year: 2011,
      price: 350000,
      mileageKm: 2011,
    }),
    true
  );

  // Fake future/2026 years and contradicting title year rejected
  assert.equal(
    isExcludedNonTargetVehicle({
      platform: 'sahibinden',
      title: 'Tofaş Şahin 1.6',
      brandModel: 'Tofaş Şahin 1.6',
      year: 2026,
      price: 290000,
      mileageKm: 150000,
    }),
    true
  );
  assert.equal(
    isExcludedNonTargetVehicle({
      platform: 'arabam',
      title: '2026 Fiat Linea 1.3 Multijet Pop',
      brandModel: 'Fiat Linea',
      year: 2026,
      price: 410000,
      mileageKm: 145000,
    }),
    true
  );
  assert.equal(
    isExcludedNonTargetVehicle({
      platform: 'sahibinden',
      title: '2014 Renault Clio 1.5 dCi',
      brandModel: 'Renault Clio',
      year: 2026,
      price: 450000,
      mileageKm: 140000,
    }),
    true
  );

  // Discontinued / pre-2000 classics & Reeder EV rejected
  assert.equal(
    isExcludedNonTargetVehicle({
      platform: 'sahibinden',
      title: '1997 Toyota Corolla 1.6 GLi',
      brandModel: 'Toyota Corolla',
      year: 1997,
      price: 360000,
      mileageKm: 240000,
    }),
    true
  );
  assert.equal(
    isExcludedNonTargetVehicle({
      platform: 'arabam',
      title: '1992 Renault R 12 Toros',
      brandModel: 'Renault R 12 Toros',
      year: 1992,
      price: 240000,
      mileageKm: 210000,
    }),
    true
  );
  assert.equal(
    isExcludedNonTargetVehicle({
      platform: 'sahibinden',
      title: '2026 Reeder Reev Fancy',
      brandModel: 'Reeder Reev Fancy',
      year: 2026,
      price: 280000,
      mileageKm: 80000,
    }),
    true
  );

  // Legitimate cars pass (including discontinued-later models within valid production years)
  assert.equal(
    isExcludedNonTargetVehicle({
      platform: 'arabam',
      title: '2016 Fiat Linea 1.3 Multijet Pop',
      brandModel: 'Fiat Linea',
      year: 2016,
      price: 430000,
      mileageKm: 138000,
    }),
    false
  );
  assert.equal(
    isExcludedNonTargetVehicle({
      platform: 'sahibinden',
      title: '2012 Renault Fluence 1.5 dCi',
      brandModel: 'Renault Fluence',
      year: 2012,
      price: 465000,
      mileageKm: 145000,
    }),
    false
  );
  assert.equal(
    isExcludedNonTargetVehicle({
      platform: 'arabam',
      title: '2016 Renault Clio 1.5 dCi Touch',
      brandModel: 'Renault Clio',
      year: 2016,
      price: 470000,
      mileageKm: 142000,
    }),
    false
  );

  // Scoring disqualifies < 70k km and discontinued classic
  const lowKmScore = scoreListing({ ...cleanBaseCar, mileageKm: 42000 }, DEFAULT_PREFERENCES, 2026);
  assert.equal(lowKmScore.breakdown.eligible, false);
  assert.ok(lowKmScore.breakdown.disqualifiedReason !== null);
});


