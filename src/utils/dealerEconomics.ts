import type {
  DealerAnalysis,
  DealerCall,
  LiquidityGrade,
  ListingInput,
  RadarPreferences,
} from '../types/radar.ts';
import { normalizeTurkish } from './scoring.ts';

const FAST_LIQUID_MODELS = [
  'clio',
  'egea',
  'i20',
  'polo',
  'corolla',
  'focus',
  'megane',
  'symbol',
  'fiesta',
  'astra',
  'corsa',
];

const MEDIUM_LIQUID_MODELS = ['linea', 'fluence', '301', 'c-elysee', '208', 'sandero', 'rio', 'fabia', 'yaris'];

export function evaluateDealerEconomics(
  input: Pick<
    ListingInput,
    | 'brandModel'
    | 'title'
    | 'year'
    | 'price'
    | 'estimatedMarketValue'
    | 'estimatedExpense'
    | 'mileageKm'
    | 'heavyDamage'
    | 'paintedPartsCount'
    | 'replacedPartsCount'
    | 'tramerAmount'
  >,
  prefs?: Partial<RadarPreferences>
): DealerAnalysis {
  const targetProfit = Math.max(10000, prefs?.targetProfitTry ?? 45000);
  const prepCost = Math.max(2500, prefs?.prepCostTry ?? 7500);

  const text = normalizeTurkish(`${input.brandModel} ${input.title}`);
  const isFast = FAST_LIQUID_MODELS.some((m) => text.includes(m));
  const isMedium = MEDIUM_LIQUID_MODELS.some((m) => text.includes(m));

  // Assess market liquidity speed in Turkey
  let liquidityGrade: LiquidityGrade = 'Orta (15–30 Gün)';
  if (input.heavyDamage || input.mileageKm >= 230000 || input.replacedPartsCount >= 3) {
    liquidityGrade = 'Yavaş (30+ Gün)';
  } else if (isFast && input.mileageKm < 190000) {
    liquidityGrade = 'Çok Hızlı (7–15 Gün)';
  } else if (!isFast && !isMedium && input.mileageKm >= 180000) {
    liquidityGrade = 'Yavaş (30+ Gün)';
  }

  // Realistic 15-30 day quick resale value (slightly conservative vs optimistic asking medians)
  const baseMarket =
    input.estimatedMarketValue > 0 ? input.estimatedMarketValue : input.price;
  let quickSaleFactor = liquidityGrade === 'Çok Hızlı (7–15 Gün)' ? 0.97 : liquidityGrade === 'Orta (15–30 Gün)' ? 0.95 : 0.91;

  // Adjust resale realization for heavy paint/replaced/km wear
  if (input.replacedPartsCount >= 2) quickSaleFactor -= 0.02;
  if (input.paintedPartsCount >= 4) quickSaleFactor -= 0.015;
  if (input.heavyDamage) quickSaleFactor -= 0.16;
  quickSaleFactor = Math.max(0.7, Math.min(0.98, quickSaleFactor));

  const quickSalePrice = Math.round((baseMarket * quickSaleFactor) / 1000) * 1000;
  const expense = Math.max(0, input.estimatedExpense);

  // Realistic bargain target (typical 4%–5% cash buyer negotiation on Turkish portals)
  const bargainRate = input.price >= 450000 ? 0.045 : 0.04;
  const negotiationTargetPrice =
    Math.round((input.price * (1 - bargainRate)) / 1000) * 1000;

  const totalCostAsking = input.price + expense + prepCost;
  const totalCostBargain = negotiationTargetPrice + expense + prepCost;

  const projectedNetProfit = quickSalePrice - totalCostAsking;
  const targetNetProfitAtBargain = quickSalePrice - totalCostBargain;
  const projectedProfitPercent =
    totalCostAsking > 0
      ? Math.round((projectedNetProfit / totalCostAsking) * 1000) / 10
      : 0;

  const maxBuyPrice = Math.max(
    0,
    Math.round((quickSalePrice - expense - prepCost - targetProfit) / 1000) * 1000
  );

  let dealerCall: DealerCall;
  if (input.heavyDamage) {
    dealerCall = 'UZAK DUR';
  } else if (
    projectedNetProfit >= targetProfit ||
    (targetNetProfitAtBargain >= targetProfit &&
      liquidityGrade !== 'Yavaş (30+ Gün)')
  ) {
    dealerCall =
      projectedNetProfit >= targetProfit * 0.85
        ? 'KESİN AL / PAZARLIĞA OTUR'
        : 'PAZARLIKLA ALINIR';
  } else if (targetNetProfitAtBargain >= targetProfit * 0.55) {
    dealerCall = 'SINIRDA / RİSKLİ';
  } else {
    dealerCall = 'UZAK DUR';
  }

  let dealerVerdict: string;
  const fmt = (n: number) => `${Math.round(n / 1000).toLocaleString('tr-TR')}k TL`;
  if (input.heavyDamage) {
    dealerVerdict = `Ağır hasar/pert sinyali nedeniyle perakende çıkışı yavaş ve ekspertiz riski yüksek; hızlı satışta sermaye bağlar, uzak durulmalı.`;
  } else if (dealerCall === 'KESİN AL / PAZARLIĞA OTUR') {
    dealerVerdict = `${liquidityGrade} devir hızı var. Noter+eksper+kuaför (${fmt(prepCost)}) ve bakım (${fmt(expense)}) dahil ilan fiyatından bile ${projectedNetProfit.toLocaleString('tr-TR')} TL net kâr potansiyeli mevcut. ${fmt(negotiationTargetPrice)} bandına bağlanırsa ${targetNetProfitAtBargain.toLocaleString('tr-TR')} TL temiz al-sat bırakır.`;
  } else if (dealerCall === 'PAZARLIKLA ALINIR') {
    dealerVerdict = `İlan fiyatından kâr marjı dar (${projectedNetProfit.toLocaleString('tr-TR')} TL), ancak ${fmt(maxBuyPrice)} tavan alış fiyatının altına çekilirse ${fmt(quickSalePrice)} hızlı satışıyla hedeflenen kârı yakalar.`;
  } else if (dealerCall === 'SINIRDA / RİSKLİ') {
    dealerVerdict = `Hızlı satış değeri ~${fmt(quickSalePrice)}. Masraf ve devir sonrası kâr hedefi (${fmt(targetProfit)}) için en fazla ${fmt(maxBuyPrice)} ödenmeli; satıcı bu rakama inmezse sermaye bekletir.`;
  } else {
    dealerVerdict = `Piyasa hızlı satış çıkışına (${fmt(quickSalePrice)}) göre fiyat yüksek; masraf ve devir eklendiğinde ${projectedNetProfit < 0 ? 'zarar riski taşıyor' : 'yeterli al-sat marjı bırakmıyor'}. Tavan alış: ${fmt(maxBuyPrice)}.`;
  }

  return {
    quickSalePrice,
    prepAndTransferCost: prepCost,
    negotiationTargetPrice,
    maxBuyPrice,
    projectedNetProfit,
    targetNetProfitAtBargain,
    projectedProfitPercent,
    liquidityGrade,
    dealerCall,
    dealerVerdict,
  };
}
