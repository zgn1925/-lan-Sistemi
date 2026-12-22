import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyElectronicsBenchmarksAndScore,
  buildElectronicsSearchLinks,
  isElectronicsJunkOrAccessory,
  isEligibleIphone11Plus,
  isRealisticElectronicsPrice,
  normalizeElectronicsCity,
  parseIphoneModel,
  parsePriceTry,
  parseRawElectronicsText,
} from './electronics';

test('parseIphoneModel strictly accepts iPhone 11 and newer', () => {
  assert.equal(isEligibleIphone11Plus('Apple iPhone 11 128 GB Temiz'), true);
  assert.equal(isEligibleIphone11Plus('iPhone 13 Pro Max 256GB TR'), true);
  assert.equal(isEligibleIphone11Plus('iPhone 15 128 GB Kutulu'), true);
  assert.equal(isEligibleIphone11Plus('iPhone 16 Pro 512GB'), true);

  assert.equal(isEligibleIphone11Plus('iPhone X 64GB'), false);
  assert.equal(isEligibleIphone11Plus('iPhone XS Max 256GB'), false);
  assert.equal(isEligibleIphone11Plus('iPhone 8 Plus 64GB'), false);
  assert.equal(isEligibleIphone11Plus('Samsung Galaxy S23 Ultra'), false);

  const p14 = parseIphoneModel('iPhone 14 Pro Max 256 GB Beyaz');
  assert.equal(p14.canonicalName, 'iPhone 14 Pro Max');
  assert.equal(p14.storageGb, 256);
});

test('TV listings, PS4 consoles, boxes, and accessories are strictly rejected', () => {
  assert.equal(isElectronicsJunkOrAccessory('Samsung 55 inç 4K QLED Smart TV'), true);
  assert.equal(isElectronicsJunkOrAccessory('LG OLED 55 Televizyon'), true);
  assert.equal(isElectronicsJunkOrAccessory('PlayStation 4 Slim 500GB', 'playstation'), true);
  assert.equal(isElectronicsJunkOrAccessory('PS5 DualSense sadece kol', 'playstation'), true);
  assert.equal(isElectronicsJunkOrAccessory('iPhone 13 boş kutu satılık', 'telefon'), true);
  assert.equal(isElectronicsJunkOrAccessory('iPhone 14 Pro silikon kılıf', 'telefon'), true);
  assert.equal(isElectronicsJunkOrAccessory('Laptop soğutucu stand', 'bilgisayar'), true);

  assert.equal(isElectronicsJunkOrAccessory('iPhone 13 128GB TR kutulu tertemiz', 'telefon'), false);
  assert.equal(isElectronicsJunkOrAccessory('PlayStation 5 Slim 1TB çift kol', 'playstation'), false);
  assert.equal(isElectronicsJunkOrAccessory('MacBook Air M1 8GB 256GB SSD', 'bilgisayar'), false);
});

test('parsePriceTry ignores monthly installments and picks realistic model price', () => {
  assert.equal(parsePriceTry('iPhone 13 128GB aylık 2.500 TL x 12 taksit 22.000 TL', 27500), 22000);
  assert.equal(parsePriceTry('PS5 Slim 1TB kapora 1.000 TL kargo 150 TL 18.500 TL', 24000), 18500);
  assert.equal(isRealisticElectronicsPrice('playstation', 'PlayStation 5 Slim CD', '1TB', 3500), false);
  assert.equal(isRealisticElectronicsPrice('playstation', 'PlayStation 5 Slim CD', '1TB', 18500), true);
  assert.equal(isRealisticElectronicsPrice('telefon', 'iPhone 13', '128GB', 2900), false);
  assert.equal(isRealisticElectronicsPrice('telefon', 'iPhone 13', '128GB', 21000), true);
});

test('normalizeElectronicsCity recognizes İzmir, Didim, Aydın, Kuşadası, Manisa', () => {
  assert.equal(normalizeElectronicsCity('Bornova İzmir').city, 'İzmir');
  assert.equal(normalizeElectronicsCity('Altınkum Didim').city, 'Didim');
  assert.equal(normalizeElectronicsCity('Kuşadası Aydın').city, 'Kuşadası');
  assert.equal(normalizeElectronicsCity('Efeler Aydın').city, 'Aydın');
  assert.equal(normalizeElectronicsCity('Turgutlu Manisa').city, 'Manisa');
  assert.equal(normalizeElectronicsCity('Kadıköy İstanbul').city, null);
});

test('parseRawElectronicsText removes TV, PS4, iPhone <11, bogus prices, and non-target Letgo cities', () => {
  const raw = [
    'iPhone 13 128GB TR Kutulu Pil 91 | 21.000 TL | PV:1 | Bornova İzmir | Bugün | https://www.sahibinden.com/ilan/cep-telefonu-1234567890/detay',
    'iPhone 8 Plus 64GB Tertemiz | 8.500 TL | İzmir | Bugün | https://www.sahibinden.com/ilan/cep-telefonu-1234567891/detay',
    'iPhone 13 128GB | 2.500 TL | İzmir | Bugün | https://www.sahibinden.com/ilan/cep-telefonu-1234567899/detay',
    'Samsung 55 inç 4K QLED TV | 12.000 TL | Kuşadası | Bugün | https://www.sahibinden.com/ilan/tv-1234567895/detay',
    'PlayStation 4 Pro 1TB | 11.000 TL | İzmir | Bugün | https://www.sahibinden.com/ilan/oyun-1234567888/detay',
    'PlayStation 5 Slim 1TB 2 Kol | 17.500 TL | PV:1 | Didim | 2 gün önce | https://www.sahibinden.com/ilan/oyun-1234567894/detay',
    'MacBook Air M1 256GB | 16.500 TL | PV:1 | Manisa | Bugün | https://www.sahibinden.com/ilan/pc-1234567896/detay',
    'MacBook Air M1 256GB | 17.000 TL | PV:1 | Manisa | Bugün | https://www.letgo.com/item/mac-98765432',
    'PlayStation 5 Slim 1TB | 18.000 TL | PV:1 | İzmir | Bugün | https://www.letgo.com/item/ps5-98765433',
  ].join('\n');

  const parsed = parseRawElectronicsText(raw);
  assert.equal(parsed.length, 4);
  assert.deepEqual(
    parsed.map((p) => `${p.platform}:${p.category}:${p.city}`),
    ['sahibinden:telefon:İzmir', 'sahibinden:playstation:Didim', 'sahibinden:bilgisayar:Manisa', 'letgo:playstation:İzmir']
  );
  assert.equal(parsed.every((p) => p.priceVerified === true), true);
});

test('applyElectronicsBenchmarksAndScore computes ROI and rewards İzmir/Didim under-market flips', () => {
  const inputs = parseRawElectronicsText(
    [
      'iPhone 13 128GB Kutulu Pil 92 | 20.500 TL | PV:1 | İzmir | Bugün | https://www.sahibinden.com/ilan/tel-1111111111/detay',
      'iPhone 13 128GB | 34.000 TL | PV:1 | Manisa | 3 gün önce | https://www.sahibinden.com/ilan/tel-1111111112/detay',
    ].join('\n')
  );
  const scored = applyElectronicsBenchmarksAndScore(inputs);
  assert.equal(scored.length, 2);
  assert.ok(scored[0].scoreTotal > scored[1].scoreTotal);
  assert.ok(scored[0].estimatedProfit > 0);
  assert.ok(scored[0].roiPercent > 0);
});

test('buildElectronicsSearchLinks uses verified real Sahibinden & Letgo URLs with zero TV or dead slugs', () => {
  const links = buildElectronicsSearchLinks();
  assert.equal(links.some((l) => (l.category as string) === 'televizyon'), false);
  // Zero expired OLX/Letgo slugs or invalid Sahibinden slugs
  for (const l of links) {
    assert.equal(/izmir_g4000018|didim_g5000049|_c3002|_c3562|items\/q-|cep-telefonu-modeller-apple-iphone|oyun-konsolu-playstation-5/.test(l.url), false, `Dead slug in ${l.url}`);
  }
  assert.equal(links.filter((l) => l.platform === 'sahibinden' && l.cityLabel === 'İzmir' && l.url.includes('address_city=35') && l.url.includes('date=3days')).length, 3);
  assert.equal(links.filter((l) => l.platform === 'sahibinden' && l.cityLabel.includes('Didim') && l.url.includes('address_city=9') && l.url.includes('date=3days')).length, 3);
  assert.ok(links.some((l) => l.platform === 'sahibinden' && l.category === 'bilgisayar' && l.url.includes('bilgisayar-dizustu-notebook')));
  assert.equal(links.filter((l) => l.platform === 'letgo' && l.cityLabel === 'Sadece İzmir').length, 3);
  assert.equal(links.filter((l) => l.platform === 'letgo' && l.cityLabel === 'Sadece Didim').length, 3);
  assert.ok(links.some((l) => l.platform === 'letgo' && l.url.includes('iphone-ios-telefon_c15001')));
  assert.ok(links.some((l) => l.platform === 'letgo' && l.url.includes('dizustu-bilgisayar_c15020')));
  assert.ok(links.some((l) => l.platform === 'letgo' && l.url.includes('category_id=15097')));
});
