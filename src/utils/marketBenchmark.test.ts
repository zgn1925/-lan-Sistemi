import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBenchmarksAndRescore,
  computeMarketBenchmarks,
  extractListingNoFromUrlOrText,
  parseBulkSearchText,
} from './marketBenchmark';
import { DEFAULT_PREFERENCES } from './scoring';
import { buildSeedListings } from '../data/seedListings';

test('extractListingNoFromUrlOrText extracts listing IDs from Sahibinden, Arabam, Letgo, and text', () => {
  assert.equal(
    extractListingNoFromUrlOrText(
      'https://www.sahibinden.com/ilan/vasita-otomobil-renault-clio-1219482710/detay'
    ),
    '1219482710'
  );
  assert.equal(
    extractListingNoFromUrlOrText(
      'https://www.arabam.com/ilan/sahibinden-satilik-fiat-egea/26894123'
    ),
    '26894123'
  );
  assert.equal(
    extractListingNoFromUrlOrText('https://www.letgo.com/item/hyundai-i20-iid-1698412345'),
    '1698412345'
  );
  assert.equal(extractListingNoFromUrlOrText('İlan No: 987654321'), '987654321');
});

test('computeMarketBenchmarks learns peer median and skips heavy damage outliers', () => {
  const peers = [
    { brandModel: 'Renault Clio', title: 'Clio', year: 2016, price: 480000, heavyDamage: false },
    { brandModel: 'Renault Clio', title: 'Clio', year: 2016, price: 500000, heavyDamage: false },
    { brandModel: 'Renault Clio', title: 'Clio', year: 2017, price: 520000, heavyDamage: false },
    { brandModel: 'Renault Clio', title: 'Clio', year: 2016, price: 290000, heavyDamage: true },
  ];
  const stats = computeMarketBenchmarks(peers);
  const clioStats = stats.get('clio__2016');
  assert.ok(clioStats);
  assert.equal(clioStats.count, 3);
  assert.equal(clioStats.medianPrice, 500000);
});

test('parseBulkSearchText parses multi-listing copy-paste dumps and dedupes by listing number', () => {
  const dump = [
    '2016 Renault Clio 1.5 dCi Touch\t2016\t135.000 km\t475.000 TL\tİzmir\tBugün\tİlan No: 121900111',
    '2017 Fiat Egea 1.3 Multijet\t2017\t148.000 km\t460.000 TL\tManisa\tDün\tİlan No: 121900222',
    '2015 Hyundai i20 1.2 Jump\t2015\t140.000 km\t430.000 TL\tAydın\t2 gün önce\tİlan No: 121900333',
    '2016 Renault Clio 1.5 dCi Touch\t2016\t135.000 km\t475.000 TL\tİzmir\tBugün\tİlan No: 121900111',
  ].join('\n');

  const parsed = parseBulkSearchText(dump, 'sahibinden', DEFAULT_PREFERENCES);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].listingNo, '121900111');
  assert.equal(parsed[1].city, 'Manisa');
  assert.equal(parsed[2].city, 'Aydın');
});

test('applyBenchmarksAndRescore updates peerCount and peerMedianPrice on seed listings', () => {
  const seeds = buildSeedListings(DEFAULT_PREFERENCES);
  const rescored = applyBenchmarksAndRescore(seeds, DEFAULT_PREFERENCES);
  assert.equal(rescored.length, seeds.length);
  assert.ok(rescored.every((c) => (c.peerCount ?? 0) >= 1 && (c.peerMedianPrice ?? 0) > 0));
});

test('parseBulkSearchText handles pipe-delimited rows with Turkish İzmir city without merging', () => {
  const pipeDump = [
    '2016 Renault Clio 1.5 dCi Touch | 435.000 TL | 132.000 km | İzmir Bornova | Bugün | İlan No: 1221001101',
    '2016 Renault Clio 1.5 dCi Joy | 479.000 TL | 145.000 km | Manisa Yunusemre | Dün | İlan No: 1221001102',
    '2017 Renault Clio 1.5 dCi Icon | 495.000 TL | 128.000 km | Aydın Efeler | Bugün | İlan No: 1221001103',
  ].join('\n');

  const parsed = parseBulkSearchText(pipeDump, 'sahibinden', DEFAULT_PREFERENCES);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].city, 'İzmir');
  assert.equal(parsed[0].listingNo, '1221001101');
  assert.equal(parsed[2].city, 'Aydın');
});

test('parseBulkSearchText supports benchmark poolRole, Hyundai Getz, and detailPage tramer enrichment', () => {
  const benchDump = [
    'Hyundai Getz 1.5 CRDi | 345.000 TL | 2009 | 190.000 km | İstanbul | İlan No: 123000111 | https://www.sahibinden.com/ilan/vasita-otomobil-hyundai-getz-123000111/detay',
    'Hyundai Getz 1.5 CRDi | 395.000 TL | 2008 | 145.000 km | Ankara | İlan No: 123000222 | https://www.sahibinden.com/ilan/vasita-otomobil-hyundai-getz-123000222/detay',
    'Hyundai Getz 1.5 CRDi | 365.000 TL | 2009 | 175.000 km | İzmir | İlan No: 123000333 | https://www.sahibinden.com/ilan/vasita-otomobil-hyundai-getz-123000333/detay',
  ].join('\n');

  const parsedBench = parseBulkSearchText(benchDump, 'sahibinden', DEFAULT_PREFERENCES, {
    poolRole: 'benchmark',
  });
  assert.equal(parsedBench.length, 3);
  assert.equal(parsedBench[0].brandModel, 'Hyundai Getz');
  assert.equal(parsedBench[0].city, 'İstanbul');
  assert.equal(parsedBench[0].poolRole, 'benchmark');
  assert.equal(parsedBench[0].peerCount, 3);

  const detailParsed = parseBulkSearchText(
    '2016 Renault Clio 1.5 dCi\n440.000 TL\n135.000 km\nİzmir Bornova\nTramer: 4.200 TL, 2 parça boya, 0 değişen, ağır hasar kaydı yoktur.',
    'sahibinden',
    DEFAULT_PREFERENCES,
    {
      isDetailPage: true,
      detailPageUrl: 'https://www.sahibinden.com/ilan/vasita-otomobil-renault-clio-123999111/detay',
    }
  );
  assert.equal(detailParsed.length, 1);
  assert.equal(detailParsed[0].listingNo, '123999111');
  assert.equal(detailParsed[0].tramerAmount, 4200);
  assert.equal(detailParsed[0].paintedPartsCount, 2);
  assert.equal(detailParsed[0].rawDetailsFetched, true);
  assert.equal(
    detailParsed[0].sourceUrl,
    'https://www.sahibinden.com/ilan/vasita-otomobil-renault-clio-123999111/detay'
  );
});

test('parseBulkSearchText skips sold rows, Letgo rows, parses million-TL benchmark prices, and bare Arabam KM', () => {
  const arabamAndSoldDump = [
    'Renault Clio 1.5 dCi | 2016 | 145.000 | 455.000 TL | Bugün | İzmir / Bornova | İlan No: 26890001 | https://www.arabam.com/ilan/sahibinden/26890001',
    'Fiat Egea 1.3 Multijet | 2017 | 130.000 | 465.000 TL | Satıldı | İzmir / Buca | İlan No: 26890002 | https://www.arabam.com/ilan/sahibinden/26890002',
    'Hyundai i30 1.6 CRDi | 485.000,00 TL | İzmir | İlan No: 1698412999 | https://www.letgo.com/item/hyundai-i30-iid-1698412999',
    'Volkswagen Golf 1.6 TDI | 2016 | 148.000 km | 1.200.000 TL | İzmir | İlan No: 1219999000 | https://www.sahibinden.com/ilan/vasita-otomobil-vw-golf-1219999000/detay',
    'Opel Astra 1.3 CDTI | 2015 | 152.000 km | 485.000 TL | İzmir | İlan No: 26890003 | https://www.arabam.com/ilan/sahibinden/26890003',
  ].join('\n');

  const targetParsed = parseBulkSearchText(arabamAndSoldDump, 'auto', DEFAULT_PREFERENCES, {
    poolRole: 'target',
    detailPageUrl: 'https://www.arabam.com/ikinci-el/otomobil/izmir?days=1',
  });
  // Sold row (26890002), Letgo row (1698412999), and 1.2M extreme out-of-budget row skipped
  assert.equal(targetParsed.length, 2);
  assert.equal(targetParsed[0].mileageKm, 145000);
  assert.equal(targetParsed[0].price, 455000);
  assert.equal(targetParsed[1].listingNo, '26890003');
  assert.equal(targetParsed[1].price, 485000);

  const benchMillion = parseBulkSearchText(
    '2018 Volkswagen Golf 1.6 TDI | 1.200.000 TL | 110.000 km | İstanbul | İlan No: 123456789 | https://www.sahibinden.com/ilan/vasita-otomobil-vw-golf-123456789/detay',
    'sahibinden',
    DEFAULT_PREFERENCES,
    { poolRole: 'benchmark' }
  );
  assert.equal(benchMillion.length, 1);
  assert.equal(benchMillion[0].price, 1200000);
});

test('parseBulkSearchText isDetailPage reads tramer and paint info past line 80 and multi-line Yil/KM', () => {
  const filler = Array.from({ length: 85 }, (_, idx) => `Menü öğesi ${idx + 1}`).join('\n');
  const longDetail = [
    '2017 Ford Fiesta 1.5 TDCi Trend',
    '468.000 TL',
    'Yıl',
    '2017',
    'KM',
    '142.000',
    'İzmir / Karşıyaka',
    filler,
    'Boyalı Parça: 3',
    'Değişen Parça: 1',
    'Tramer: 6.500 TL — Ağır hasar kaydı kesinlikle yoktur.',
  ].join('\n');

  const parsed = parseBulkSearchText(longDetail, 'sahibinden', DEFAULT_PREFERENCES, {
    isDetailPage: true,
    detailPageUrl: 'https://www.sahibinden.com/ilan/vasita-otomobil-ford-fiesta-124888999/detay',
  });

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].year, 2017);
  assert.equal(parsed[0].mileageKm, 142000);
  assert.equal(parsed[0].paintedPartsCount, 3);
  assert.equal(parsed[0].replacedPartsCount, 1);
  assert.equal(parsed[0].tramerAmount, 6500);
  assert.equal(parsed[0].heavyDamage, false);
  assert.equal(parsed[0].rawDetailsFetched, true);
});

import { findNearestPeers } from './marketBenchmark';

test('findNearestPeers ranks clean nearby year/KM comparables from lowest price up and skips heavy damage', () => {
  const base = buildSeedListings(DEFAULT_PREFERENCES)[0];
  const target = {
    ...base,
    id: 'target-clio',
    listingNo: '9001',
    brandModel: 'Renault Clio',
    title: '2016 Renault Clio',
    year: 2016,
    mileageKm: 135000,
    price: 465000,
    heavyDamage: false,
  };
  const pool = [
    target,
    { ...target, id: 'p1', listingNo: '9002', year: 2015, mileageKm: 145000, price: 445000 },
    { ...target, id: 'p2', listingNo: '9003', year: 2017, mileageKm: 120000, price: 485000 },
    { ...target, id: 'p3', listingNo: '9004', year: 2016, mileageKm: 150000, price: 320000, heavyDamage: true },
    { ...target, id: 'p4', listingNo: '9005', year: 2016, mileageKm: 310000, price: 399000 },
  ];

  const result = findNearestPeers(target, pool);
  assert.equal(result.totalMatchedCount, 2);
  assert.equal(result.cheapestPeerPrice, 445000);
  assert.equal(result.rankAmongPeers, 2);
  assert.equal(result.diffFromCheapest, 20000);
});

test('parseBulkSearchText skips Letgo, EVs, auto parts, <70k km, fake years, and discontinued models while preserving peersChecked', () => {
  const letgoDump = '2016 Renault Clio 1.5 dCi Touch | 455.000 TL | 138.000 km | İzmir | İlan No: 170000114 | https://www.letgo.com/item/renault-clio-iid-170000114';
  assert.equal(parseBulkSearchText(letgoDump, 'letgo', DEFAULT_PREFERENCES).length, 0);

  const mixedDump = [
    '2024 Volta EV2 Elektrikli Otomobil | 340.000 TL | 85.000 km | İzmir | İlan No: 269000111 | https://www.arabam.com/ilan/sahibinden/269000111',
    '2026 Reeder Reev Fancy | 280.000 TL | 80.000 km | İzmir | İlan No: 269000112 | https://www.arabam.com/ilan/sahibinden/269000112',
    '4 Adet Oto Lastik Jant Takımı | 260.000 TL | İzmir | İlan No: 269000113 | https://www.arabam.com/ilan/sahibinden/269000113',
    '2013 Opel Astra 1.3 CDTI | 460.000 TL | 36.000 km | İzmir | İlan No: 269000115 | https://www.arabam.com/ilan/sahibinden/269000115',
    '2026 Tofaş Şahin 1.6 | 290.000 TL | 150.000 km | İzmir | İlan No: 269000116 | https://www.arabam.com/ilan/sahibinden/269000116',
    '1992 Renault R 12 Toros | 240.000 TL | 210.000 km | İzmir | İlan No: 269000117 | https://www.arabam.com/ilan/sahibinden/269000117',
    '2016 Renault Clio 1.5 dCi Touch | 455.000 TL | 138.000 km | İzmir | İlan No: 269000114 | https://www.arabam.com/ilan/sahibinden/269000114',
    '2011 Fiat Linea 1.3 Multijet | 350.000 TL | 2.011 | 158.000 km | İzmir | İlan No: 269000118 | https://www.arabam.com/ilan/sahibinden/269000118',
  ].join('\n');

  const parsed = parseBulkSearchText(mixedDump, 'arabam', DEFAULT_PREFERENCES);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].listingNo, '269000114');
  assert.equal(parsed[1].listingNo, '269000118');
  assert.equal(parsed[1].mileageKm, 158000);

  const withChecks = [{ ...parsed[0], rawDetailsFetched: true, peersChecked: true, peersCheckedAtIso: '2026-12-18T00:00:00.000Z' }];
  const rescored = applyBenchmarksAndRescore(withChecks, DEFAULT_PREFERENCES);
  assert.equal(rescored[0].rawDetailsFetched, true);
  assert.equal(rescored[0].peersChecked, true);
});



