export type ElectronicsCategory = 'telefon' | 'playstation' | 'bilgisayar';

export type ElectronicsCity = 'İzmir' | 'Didim' | 'Aydın' | 'Kuşadası' | 'Manisa';

export type ElectronicsPlatform = 'sahibinden' | 'letgo' | 'manuel';

export type ElectronicsCondition = 'sifir_gibi' | 'cok_iyi' | 'iyi' | 'orta' | 'bilinmiyor';

export type ElectronicsWatchStatus = 'yeni' | 'favori' | 'gorusuldu' | 'elendi';

export type ElectronicsDealCall =
  | 'FIRSAT / HEMEN YAZ'
  | 'PAZARLIKLA ALINIR'
  | 'PİYASA FİYATI'
  | 'PAHALI / GEÇ';

export interface ElectronicsListingInput {
  platform: ElectronicsPlatform;
  listingNo?: string;
  sourceUrl: string;
  category: ElectronicsCategory;
  title: string;
  brandModel: string;
  storageOrSpec: string;
  price: number;
  priceVerified?: boolean; // true only when read from exact listing card/detail price element
  city: ElectronicsCity;
  district: string;
  listingDateStr: string;
  daysAgo: number;
  condition: ElectronicsCondition;
  isForeignDevice?: boolean; // Yurt dışı / kayıtsız phone warning
  batteryHealth?: number | null;
  hasBoxOrWarranty?: boolean;
  sellerType?: string;
  rawDetailsFetched?: boolean;
  peersChecked?: boolean;
  rawTextSnippet?: string;
}

export interface ElectronicsListing extends ElectronicsListingInput {
  id: string;
  benchmarkKey: string;
  peerCount: number;
  peerMedianPrice: number;
  estimatedMarketValue: number;
  quickSalePrice: number;
  marketDiffPercent: number; // positive = below market (good!)
  estimatedProfit: number;
  roiPercent: number;
  negotiationTargetPrice: number;
  maxBuyPrice: number;
  scoreTotal: number; // 0-100
  dealCall: ElectronicsDealCall;
  verdict: string;
  pros: string[];
  cons: string[];
  watchStatus: ElectronicsWatchStatus;
  personalNote: string;
  eligible: boolean;
  disqualifiedReason: string | null;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface ElectronicsSearchLink {
  id: string;
  platform: 'sahibinden' | 'letgo';
  category: ElectronicsCategory;
  cityLabel: string;
  label: string;
  description: string;
  url: string;
  freshness: string;
}
