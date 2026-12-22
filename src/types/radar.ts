export type PlatformId = 'sahibinden' | 'arabam' | 'letgo' | 'manuel';

export type WatchStatus = 'yeni' | 'favori' | 'gorusuldu' | 'elendi';

export type AegeanCity = 'İzmir' | 'Manisa' | 'Aydın' | 'Denizli' | 'Balıkesir';

export type LiquidityGrade =
  | 'Çok Hızlı (7–15 Gün)'
  | 'Orta (15–30 Gün)'
  | 'Yavaş (30+ Gün)';

export type DealerCall =
  | 'KESİN AL / PAZARLIĞA OTUR'
  | 'PAZARLIKLA ALINIR'
  | 'SINIRDA / RİSKLİ'
  | 'UZAK DUR';

export interface DealerAnalysis {
  quickSalePrice: number;
  prepAndTransferCost: number;
  negotiationTargetPrice: number;
  maxBuyPrice: number;
  projectedNetProfit: number;
  targetNetProfitAtBargain: number;
  projectedProfitPercent: number;
  liquidityGrade: LiquidityGrade;
  dealerCall: DealerCall;
  dealerVerdict: string;
}

export interface ScoreWeights {
  price: number;
  damage: number;
  mileage: number;
  expense: number;
  distance: number;
}

export interface RadarPreferences {
  baseCity: AegeanCity;
  targetCities: string[];
  minPrice: number;
  maxPrice: number;
  maxDaysOld: number;
  excludeHeavyDamage: boolean;
  targetProfitTry?: number;
  prepCostTry?: number;
  weights: ScoreWeights;
}

export interface ScoreBreakdown {
  priceScore: number;
  priceMax: number;
  damageScore: number;
  damageMax: number;
  mileageScore: number;
  mileageMax: number;
  expenseScore: number;
  expenseMax: number;
  distanceScore: number;
  distanceMax: number;
  total: number;
  netCost: number;
  marketDiffPercent: number;
  disqualifiedReason: string | null;
  eligible: boolean;
  eligibilityNotes: string[];
}

export interface ListingInput {
  platform: PlatformId;
  listingNo?: string;
  sourceUrl: string;
  title: string;
  brandModel: string;
  year: number;
  price: number;
  estimatedMarketValue: number;
  estimatedExpense: number;
  mileageKm: number;
  fuelType: string;
  transmission: string;
  city: string;
  district: string;
  listingDateStr: string;
  daysAgo: number;
  heavyDamage: boolean;
  tramerAmount: number;
  paintedPartsCount: number;
  replacedPartsCount: number;
  damageSummary: string;
  expenseSummary: string;
  verdict: string;
  pros: string[];
  cons: string[];
  sellerType?: string;
  rawDetailsFetched?: boolean;
  peersChecked?: boolean;
  peersCheckedAtIso?: string;
}

export interface AnalyzedListing extends ListingInput {
  id: string;
  distanceKm: number;
  scoreTotal: number;
  scoreBreakdown: ScoreBreakdown;
  dealerAnalysis?: DealerAnalysis;
  watchStatus: WatchStatus;
  personalNote: string;
  createdAtIso: string;
  updatedAtIso: string;
  peerCount?: number;
  peerMedianPrice?: number;
  peerKmMedian?: number;
  poolRole?: 'target' | 'benchmark';
  isSeed?: boolean;
}

export interface DiscoveredCandidate {
  id: string;
  platform: PlatformId;
  listingNo?: string;
  title: string;
  url: string;
  snippet: string;
  city: string;
  district?: string;
  priceHint: number | null;
  yearHint: number | null;
  kmHint: number | null;
  fuelHint?: string;
  transmissionHint?: string;
  heavyDamageRisk: boolean;
  publishedHint: string;
  daysAgoHint?: number;
}

export interface SweepPlatformReport {
  platform: PlatformId;
  label: string;
  status: 'ok' | 'partial' | 'blocked' | 'error';
  fetchedCount: number;
  message: string;
}

export interface PlatformSearchLink {
  platform: PlatformId;
  label: string;
  description: string;
  url: string;
  strategyNote: string;
}

export interface AutopilotLogEntry {
  atIso: string;
  source: 'daemon' | 'opera-bridge' | 'manual';
  fetchedCount: number;
  addedCount: number;
  hotDealsCount: number;
  summary: string;
}

export interface AutopilotStatusResponse {
  enabled: boolean;
  intervalMinutes: number;
  lastRunIso: string | null;
  nextRunIso: string | null;
  totalCycles: number;
  poolCount: number;
  hotDealsCount: number;
  bridgeTokenConfigured: boolean;
  bridgeTokenSource?: 'env' | 'claimed' | 'none';
  lastSummary: string;
  recentLogs: AutopilotLogEntry[];
  recentHotDeals: AnalyzedListing[];
}
