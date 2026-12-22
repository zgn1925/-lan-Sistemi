import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateDealerEconomics } from './dealerEconomics';

test('evaluateDealerEconomics identifies high-profit liquid deal accurately', () => {
  const res = evaluateDealerEconomics(
    {
      brandModel: 'Renault Clio 1.5 dCi Touch',
      title: '2016 Renault Clio 1.5 dCi Touch',
      year: 2016,
      price: 425000,
      estimatedMarketValue: 510000,
      estimatedExpense: 7000,
      mileageKm: 132000,
      heavyDamage: false,
      paintedPartsCount: 1,
      replacedPartsCount: 0,
      tramerAmount: 3000,
    },
    { targetProfitTry: 45000, prepCostTry: 7500 }
  );

  assert.equal(res.liquidityGrade, 'Çok Hızlı (7–15 Gün)');
  assert.equal(res.dealerCall, 'KESİN AL / PAZARLIĞA OTUR');
  assert.ok(res.projectedNetProfit >= 45000);
  assert.ok(res.targetNetProfitAtBargain > res.projectedNetProfit);
  assert.ok(res.maxBuyPrice > 425000);
});

test('evaluateDealerEconomics rejects heavy damage and overpriced slow vehicles', () => {
  const heavy = evaluateDealerEconomics({
    brandModel: 'Volkswagen Polo',
    title: 'Polo Ağır Hasarlı',
    year: 2015,
    price: 375000,
    estimatedMarketValue: 490000,
    estimatedExpense: 15000,
    mileageKm: 162000,
    heavyDamage: true,
    paintedPartsCount: 5,
    replacedPartsCount: 2,
    tramerAmount: 90000,
  });

  assert.equal(heavy.dealerCall, 'UZAK DUR');
  assert.equal(heavy.liquidityGrade, 'Yavaş (30+ Gün)');

  const overpriced = evaluateDealerEconomics(
    {
      brandModel: 'Opel Corsa',
      title: 'Corsa',
      year: 2014,
      price: 410000,
      estimatedMarketValue: 415000,
      estimatedExpense: 18000,
      mileageKm: 195000,
      heavyDamage: false,
      paintedPartsCount: 3,
      replacedPartsCount: 1,
      tramerAmount: 10000,
    },
    { targetProfitTry: 45000, prepCostTry: 7500 }
  );
  assert.equal(overpriced.dealerCall, 'UZAK DUR');
  assert.ok(overpriced.projectedNetProfit < 0);
});
