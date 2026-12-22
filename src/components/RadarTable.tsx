import { useEffect, useState } from 'react';
import {
  Search,
  ArrowUpDown,
  ExternalLink,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
} from 'lucide-react';
import type { AnalyzedListing, PlatformId } from '../types/radar';
import { AEGEAN_CITIES, resolveListingUrl } from '../utils/scoring';

export type SortKey = 'score' | 'profit' | 'price' | 'netCost' | 'km' | 'distance' | 'daysAgo';

interface RadarTableProps {
  listings: AnalyzedListing[];
  selectedId: string | null;
  onSelect: (listing: AnalyzedListing) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  platformFilter: 'all' | PlatformId;
  onPlatformFilterChange: (p: 'all' | PlatformId) => void;
  cityFilter: string;
  onCityFilterChange: (c: string) => void;
  onlyEligible: boolean;
  onOnlyEligibleChange: (v: boolean) => void;
  onlyInspected?: boolean;
  onOnlyInspectedChange?: (v: boolean) => void;
  showBenchmarks?: boolean;
  onShowBenchmarksChange?: (v: boolean) => void;
  benchmarkCount?: number;
  sortKey: SortKey;
  onSortKeyChange: (k: SortKey) => void;
  onResetFilters: () => void;
  onOpenAnalyzer: () => void;
  onVisitListing?: (listing: AnalyzedListing) => void;
  onOpenPeerTest?: (listing: AnalyzedListing) => void;
}

const PLATFORM_LABELS: Record<PlatformId, string> = {
  sahibinden: 'Sahibinden',
  arabam: 'Arabam.com',
  letgo: 'Letgo',
  manuel: 'Manuel',
};

const WATCH_LABELS: Record<AnalyzedListing['watchStatus'], string> = {
  yeni: 'Yeni',
  favori: 'Favori',
  gorusuldu: 'Görüşüldü',
  elendi: 'Elendi',
};

function getScoreTier(score: number, disqualified: string | null) {
  if (disqualified) {
    return { text: 'Elendi', className: 'text-red-700' };
  }
  if (score >= 82) {
    return { text: 'Güçlü F/P', className: 'text-emerald-700' };
  }
  if (score >= 65) {
    return { text: 'Dengeli', className: 'text-amber-700' };
  }
  return { text: 'Zayıf', className: 'text-red-700' };
}

export function RadarTable({
  listings,
  selectedId,
  onSelect,
  searchQuery,
  onSearchChange,
  platformFilter,
  onPlatformFilterChange,
  cityFilter,
  onCityFilterChange,
  onlyEligible,
  onOnlyEligibleChange,
  onlyInspected = false,
  onOnlyInspectedChange,
  showBenchmarks = false,
  onShowBenchmarksChange,
  benchmarkCount = 0,
  sortKey,
  onSortKeyChange,
  onResetFilters,
  onOpenAnalyzer,
  onVisitListing,
  onOpenPeerTest,
}: RadarTableProps) {
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const inspectedCount = listings.filter((l) => l.rawDetailsFetched).length;
  const peersCheckedCount = listings.filter((l) => l.peersChecked).length;

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, platformFilter, cityFilter, onlyEligible, onlyInspected, sortKey, listings.length]);

  const totalPages = Math.max(1, Math.ceil(listings.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pageListings = listings.slice(startIdx, startIdx + pageSize);

  const formatTry = (val: number) => `${val.toLocaleString('tr-TR')} TL`;

  return (
    <section className="space-y-4" aria-label="Araç F/P Sıralama Listesi">
      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Platform Segmented Buttons */}
          <div
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
            role="group"
            aria-label="Platform filtresi"
          >
            {(
              [
                ['all', 'Tümü'],
                ['sahibinden', 'Sahibinden'],
                ['arabam', 'Arabam.com'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onPlatformFilterChange(key)}
                className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  platformFilter === key
                    ? 'bg-white text-slate-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Search + City + Sort */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:flex-initial min-w-[200px]">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="radar-search" className="sr-only">
                Marka, model, ilan no veya ilçe ara
              </label>
              <input
                id="radar-search"
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Model, ilan no, ilçe ara..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
              />
            </div>

            <label htmlFor="city-filter" className="sr-only">
              Şehir filtresi
            </label>
            <select
              id="city-filter"
              value={cityFilter}
              onChange={(e) => onCityFilterChange(e.target.value)}
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">Tüm Ege İlleri</option>
              {AEGEAN_CITIES.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              <ArrowUpDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              <label htmlFor="sort-select" className="sr-only">
                Sıralama ölçütü
              </label>
              <select
                id="sort-select"
                value={sortKey}
                onChange={(e) => onSortKeyChange(e.target.value as SortKey)}
                className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="score">F/P Puanı (En Yüksek)</option>
                <option value="profit">Galerici Net Kârı (En Yüksek)</option>
                <option value="netCost">Net Maliyet (En Düşük)</option>
                <option value="price">İlan Fiyatı (En Düşük)</option>
                <option value="km">Kilometre (En Düşük)</option>
                <option value="distance">Mesafe (En Yakın)</option>
                <option value="daysAgo">İlan Tarihi (En Yeni)</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyEligible}
                onChange={(e) => onOnlyEligibleChange(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>
                Yalnızca kriterlere uyanları göster (250k–550k TL · 70k+ km · 2000+ model · Son 3 gün · Ağır hasarsız)
              </span>
            </label>

            {onOnlyInspectedChange && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyInspected}
                  onChange={(e) => onOnlyInspectedChange(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>Yalnızca Denetlenmişler</span>
              </label>
            )}

            {benchmarkCount > 0 && onShowBenchmarksChange && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showBenchmarks}
                  onChange={(e) => onShowBenchmarksChange(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span>
                  Emsal muadilleri de tabloda göster ({benchmarkCount})
                </span>
              </label>
            )}
          </div>

          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {listings.length} araç · {inspectedCount} iç detay · {peersCheckedCount} emsal
          </span>
        </div>
      </div>

      {/* Empty State */}
      {listings.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h3 className="text-base font-semibold text-slate-900">
            Gösterilecek araç bulunamadı
          </h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Örnek/test kayıtları temizlendi veya filtrelerinizle eşleşen ilan yok. 7/24 Nöbetçi → Opera Köprüsü veya Toplu Tarama sekmesinden gerçek ilanları aktarabilirsiniz.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Filtreleri Sıfırla
            </button>
            <button
              type="button"
              onClick={onOpenAnalyzer}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
            >
              Yeni İlan Analiz Et
            </button>
          </div>
        </div>
      ) : (
        /* Desktop High-Density Table + Mobile Clean List + Pagination */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-2 whitespace-nowrap">Puan</th>
                  <th className="py-3 px-2 whitespace-nowrap">Araç & Kaynak</th>
                  <th className="py-3 px-2 text-right whitespace-nowrap">Fiyat / Emsal</th>
                  <th className="py-3 px-2 text-right whitespace-nowrap">Net Maliyet</th>
                  <th className="py-3 px-2 text-right whitespace-nowrap">Galerici Kâr</th>
                  <th className="py-3 px-2 text-right whitespace-nowrap">Kilometre</th>
                  <th className="py-3 px-2 whitespace-nowrap">Hasar / Tramer</th>
                  <th className="py-3 px-2 text-right whitespace-nowrap">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {pageListings.map((car) => {
                  const tier = getScoreTier(
                    car.scoreTotal,
                    car.scoreBreakdown.disqualifiedReason
                  );
                  const isSelected = selectedId === car.id;
                  const dealer = car.dealerAnalysis;
                  const profitColor =
                    !dealer || dealer.dealerCall === 'UZAK DUR'
                      ? 'text-red-700'
                      : dealer.projectedNetProfit >= 40000
                        ? 'text-emerald-700'
                        : 'text-amber-700';
                  return (
                    <tr
                      key={car.id}
                      onClick={() => onSelect(car)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-2 align-top whitespace-nowrap">
                        <div className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                          {car.scoreTotal}
                          <span className="text-xs font-normal text-slate-400">/100</span>
                        </div>
                        <div className={`text-xs font-medium ${tier.className}`}>
                          {tier.text}
                        </div>
                      </td>

                      <td className="py-3 px-2 align-top max-w-[190px]">
                        <div className="font-semibold text-slate-900 truncate">
                          {car.brandModel} ({car.year})
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          <span className="font-medium text-slate-700">
                            {PLATFORM_LABELS[car.platform]}
                          </span>
                          {car.listingNo && (
                            <span className="font-mono text-slate-600">
                              {' '}
                              · #{car.listingNo}
                            </span>
                          )}
                          {' · '}
                          <span>
                            {car.city} ({car.distanceKm} km)
                          </span>
                          {' · '}
                          <span>{car.listingDateStr}</span>
                          {car.watchStatus !== 'yeni' && (
                            <>
                              {' · '}
                              <span className="font-medium text-blue-700">
                                {WATCH_LABELS[car.watchStatus]}
                              </span>
                            </>
                          )}
                        </div>
                        {(car.rawDetailsFetched || car.peersChecked) && (
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                            {car.rawDetailsFetched && (
                              <span
                                title="İç detayları yenilendi"
                                className="inline-flex items-center gap-0.5 font-semibold text-emerald-700"
                              >
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                İç Detay
                              </span>
                            )}
                            {car.peersChecked && (
                              <span
                                title="Emsallerine bakıldı"
                                className="inline-flex items-center gap-0.5 font-semibold text-indigo-700"
                              >
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                Emsal
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-2 align-top text-right whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatTry(car.price)}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          {car.scoreBreakdown.marketDiffPercent >= 0
                            ? `-%${car.scoreBreakdown.marketDiffPercent}`
                            : `+%${Math.abs(car.scoreBreakdown.marketDiffPercent)}`}
                          {car.peerCount && car.peerCount >= 2
                            ? ` · ${car.peerCount} emsal`
                            : ''}
                        </div>
                      </td>

                      <td className="py-3 px-2 align-top text-right whitespace-nowrap">
                        <div className="font-mono font-medium text-slate-900 tabular-nums">
                          {formatTry(car.scoreBreakdown.netCost)}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          +{formatTry(car.estimatedExpense)}
                        </div>
                      </td>

                      <td className="py-3 px-2 align-top text-right whitespace-nowrap">
                        {dealer ? (
                          <>
                            <div
                              className={`font-mono font-semibold tabular-nums ${profitColor}`}
                            >
                              {dealer.projectedNetProfit >= 0 ? '+' : ''}
                              {Math.round(dealer.projectedNetProfit / 1000).toLocaleString('tr-TR')}k TL
                            </div>
                            <div className="text-xs text-slate-500 truncate max-w-[112px]">
                              Tavan: {Math.round(dealer.maxBuyPrice / 1000)}k ·{' '}
                              {dealer.dealerCall === 'KESİN AL / PAZARLIĞA OTUR'
                                ? 'Kesin Al'
                                : dealer.dealerCall === 'PAZARLIKLA ALINIR'
                                  ? 'Pazarlıkla'
                                  : dealer.dealerCall === 'SINIRDA / RİSKLİ'
                                    ? 'Sınırda'
                                    : 'Uzak Dur'}
                            </div>
                          </>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-3 px-2 align-top text-right whitespace-nowrap">
                        <div className="font-mono text-slate-900 tabular-nums">
                          {car.mileageKm.toLocaleString('tr-TR')} km
                        </div>
                        <div className="text-xs text-slate-500">{car.fuelType}</div>
                      </td>

                      <td className="py-3 px-2 align-top max-w-[125px]">
                        <div
                          className={`text-xs font-medium truncate ${
                            car.heavyDamage ? 'text-red-700' : 'text-slate-800'
                          }`}
                        >
                          {car.heavyDamage
                            ? 'Ağır Hasar Kayıtlı'
                            : car.tramerAmount > 0
                              ? `Tramer: ${formatTry(car.tramerAmount)}`
                              : 'Tramer Yok'}
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {car.replacedPartsCount} değişen · {car.paintedPartsCount} boya
                        </div>
                      </td>

                      <td
                        className="py-3 px-2 align-top text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          {onOpenPeerTest && (
                            <button
                              type="button"
                              onClick={() => onOpenPeerTest(car)}
                              title="Yakın model ve KM ile Türkiye geneli en ucuz muadilleri kıyasla"
                              className="px-1.5 py-1 text-xs font-medium text-indigo-700 bg-indigo-50 rounded-md hover:bg-indigo-100 transition-colors"
                            >
                              Emsal
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelect(car)}
                            className="px-1.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100 transition-colors"
                          >
                            Rapor
                          </button>
                          <a
                            href={resolveListingUrl(car)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => onVisitListing?.(car)}
                            aria-label={`${car.brandModel} ilanına git`}
                            title={
                              car.listingNo
                                ? `İlan No #${car.listingNo} not al ve doğrudan ilana git`
                                : 'Doğrudan ilana git'
                            }
                            className="inline-flex items-center gap-1 px-1.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 hover:text-slate-900 transition-colors"
                          >
                            <span>İlana Git</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-slate-200">
            {pageListings.map((car) => {
              const tier = getScoreTier(
                car.scoreTotal,
                car.scoreBreakdown.disqualifiedReason
              );
              return (
                <div key={car.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelect(car)}
                        className="text-left font-semibold text-slate-900 hover:text-blue-700 transition-colors"
                      >
                        {car.brandModel} ({car.year})
                      </button>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {PLATFORM_LABELS[car.platform]}
                        {car.listingNo ? ` · #${car.listingNo}` : ''} · {car.city} /{' '}
                        {car.district} · {car.listingDateStr}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                        {car.scoreTotal}/100
                      </div>
                      <div className={`text-xs font-medium ${tier.className}`}>
                        {tier.text}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                    <div>
                      <div className="text-slate-500">İlan / Net</div>
                      <div className="font-mono font-semibold text-slate-900 tabular-nums">
                        {(car.price / 1000).toFixed(0)}k /{' '}
                        {(car.scoreBreakdown.netCost / 1000).toFixed(0)}k
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Kilometre</div>
                      <div className="font-mono text-slate-900 tabular-nums">
                        {car.mileageKm.toLocaleString('tr-TR')}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-slate-500">Net Kâr</div>
                      <div className="font-mono font-semibold text-emerald-700 tabular-nums">
                        {car.dealerAnalysis
                          ? `${car.dealerAnalysis.projectedNetProfit >= 0 ? '+' : ''}${Math.round(car.dealerAnalysis.projectedNetProfit / 1000)}k`
                          : `${car.distanceKm} km`}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="text-xs text-slate-600 truncate max-w-[200px] flex flex-wrap items-center gap-1.5">
                      <span className="truncate">
                        {car.heavyDamage
                          ? 'Ağır Hasar Kayıtlı'
                          : `${car.replacedPartsCount} değişen · ${car.paintedPartsCount} boya`}
                      </span>
                      {car.rawDetailsFetched && (
                        <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700 shrink-0">
                          <CheckCircle2 className="w-3 h-3" /> İç Detay
                        </span>
                      )}
                      {car.peersChecked && (
                        <span className="inline-flex items-center gap-0.5 font-semibold text-indigo-700 shrink-0">
                          <CheckCircle2 className="w-3 h-3" /> Emsal
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onOpenPeerTest && (
                        <button
                          type="button"
                          onClick={() => onOpenPeerTest(car)}
                          className="px-2.5 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 rounded-md"
                        >
                          Emsal
                        </button>
                      )}
                      <a
                        href={resolveListingUrl(car)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => onVisitListing?.(car)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200"
                      >
                        İlana Git
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => onSelect(car)}
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-md"
                      >
                        Rapor
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination Footer */}
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 text-slate-600">
              <span className="font-mono tabular-nums">
                {startIdx + 1}–{Math.min(startIdx + pageSize, listings.length)} /{' '}
                {listings.length} araç
              </span>
              <label htmlFor="page-size-select" className="sr-only">
                Sayfa başına ilan sayısı
              </label>
              <select
                id="page-size-select"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2 py-1 bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value={25}>25 / sayfa</option>
                <option value={50}>50 / sayfa</option>
                <option value={100}>100 / sayfa</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Önceki
              </button>
              <span className="px-2.5 font-mono tabular-nums text-slate-700">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40"
              >
                Sonraki
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
