import { useState, useEffect, useMemo } from 'react';
import { X, ExternalLink, Trash2, Check, RefreshCw, CheckCircle2, Scale, Globe } from 'lucide-react';
import type { AnalyzedListing, RadarPreferences, WatchStatus } from '../types/radar';
import { buildComparableSearchLinks, resolveListingUrl } from '../utils/scoring';
import { findNearestPeers, type NearestPeerResult } from '../utils/marketBenchmark';
import { fetchApiJson } from '../utils/safeFetchJson';

interface ListingDetailDrawerProps {
  listing: AnalyzedListing | null;
  allListings?: AnalyzedListing[];
  preferences?: RadarPreferences;
  autoRunPeerTestKey?: number;
  onClose: () => void;
  onSaveStatusAndNote: (
    id: string,
    status: WatchStatus,
    note: string
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onListingUpdated?: (updated: AnalyzedListing) => Promise<void> | void;
  onAddBenchmarks?: (items: AnalyzedListing[]) => void;
  onVisitListing?: (listing: AnalyzedListing) => void;
}

const WATCH_OPTIONS: Array<{ value: WatchStatus; label: string }> = [
  { value: 'yeni', label: 'Yeni İnceleme' },
  { value: 'favori', label: 'Favori' },
  { value: 'gorusuldu', label: 'Satıcıyla Görüşüldü' },
  { value: 'elendi', label: 'Elendi' },
];

export function ListingDetailDrawer({
  listing,
  allListings = [],
  preferences,
  autoRunPeerTestKey = 0,
  onClose,
  onSaveStatusAndNote,
  onDelete,
  onListingUpdated,
  onAddBenchmarks,
  onVisitListing,
}: ListingDetailDrawerProps) {
  const [status, setStatus] = useState<WatchStatus>('yeni');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [fetchingDetail, setFetchingDetail] = useState(false);
  const [detailMessage, setDetailMessage] = useState<string | null>(null);

  const [peerTestOpen, setPeerTestOpen] = useState(false);
  const [runningPeerTest, setRunningPeerTest] = useState(false);
  const [peerNote, setPeerNote] = useState<string | null>(null);
  const [serverPeerResult, setServerPeerResult] = useState<NearestPeerResult | null>(null);

  const comparableLinks = useMemo(
    () => (listing ? buildComparableSearchLinks(listing, preferences) : null),
    [listing, preferences]
  );

  const localPeerResult = useMemo(
    () => (listing ? findNearestPeers(listing, allListings, 10) : null),
    [listing, allListings]
  );

  const activePeerResult = useMemo(() => {
    if (!serverPeerResult) return localPeerResult;
    if (!localPeerResult) return serverPeerResult;
    return serverPeerResult.totalMatchedCount >= localPeerResult.totalMatchedCount
      ? serverPeerResult
      : localPeerResult;
  }, [localPeerResult, serverPeerResult]);

  useEffect(() => {
    if (listing) {
      setStatus(listing.watchStatus);
      setNote(listing.personalNote);
      setSavedNotice(false);
      setDetailMessage(null);
      setPeerNote(null);
      setServerPeerResult(null);
      setPeerTestOpen(autoRunPeerTestKey > 0);
    }
  }, [listing?.id]);

  useEffect(() => {
    if (listing && autoRunPeerTestKey > 0) {
      handleRunPeerCompare();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRunPeerTestKey]);

  if (!listing) return null;

  const b = listing.scoreBreakdown;
  const rows = [
    { label: 'Fiyat & Piyasa Değeri', val: b.priceScore, max: b.priceMax },
    { label: 'Hasar, Boya & Tramer', val: b.damageScore, max: b.damageMax },
    { label: 'Kilometre & Model Yılı', val: b.mileageScore, max: b.mileageMax },
    { label: 'Yapılacak Masraflar', val: b.expenseScore, max: b.expenseMax },
    { label: 'Konum & Uzaklık', val: b.distanceScore, max: b.distanceMax },
  ];

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveStatusAndNote(listing.id, status, note);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const handleFetchDetails = async () => {
    if (!listing.sourceUrl) return;
    setFetchingDetail(true);
    setDetailMessage(null);
    try {
      const data = await fetchApiJson<{
        listing?: AnalyzedListing;
        detailsVerified?: boolean;
        fetchNote?: string;
        removedSold?: boolean;
      }>(
        '/api/scout/listing-detail',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ listing, preferences }),
        },
        'İç detaylar çekilemedi.'
      );
      if (data.removedSold) {
        await onDelete(listing.id);
        return;
      }
      if (data.listing && onListingUpdated && data.detailsVerified) {
        await onListingUpdated(data.listing);
      }
      setDetailMessage(
        data.fetchNote || 'İlanın güncel iç detayları ve ekspertiz özeti yenilendi.'
      );
    } catch (err) {
      setDetailMessage(
        err instanceof Error ? err.message : 'Detay güncelleme başarısız oldu.'
      );
    } finally {
      setFetchingDetail(false);
    }
  };

  const handleRunPeerCompare = async () => {
    if (!listing) return;
    setPeerTestOpen(true);
    setRunningPeerTest(true);
    setPeerNote(null);
    try {
      const data = await fetchApiJson<{
        peerComparison?: NearestPeerResult;
        updatedListing?: AnalyzedListing;
        newBenchmarks?: AnalyzedListing[];
        note?: string;
      }>(
        '/api/scout/peer-compare',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ listing, preferences }),
        },
        'Emsal testi tamamlanamadı.'
      );
      if (data.newBenchmarks && data.newBenchmarks.length > 0 && onAddBenchmarks) {
        onAddBenchmarks(data.newBenchmarks);
      }
      if (data.peerComparison) {
        setServerPeerResult(data.peerComparison);
      }
      const nextChecked: AnalyzedListing = data.updatedListing ?? {
        ...listing,
        peersChecked: true,
        peersCheckedAtIso: new Date().toISOString(),
        peerCount:
          data.peerComparison && data.peerComparison.totalMatchedCount > 0
            ? data.peerComparison.totalMatchedCount
            : listing.peerCount,
        peerMedianPrice:
          data.peerComparison?.medianPeerPrice ?? listing.peerMedianPrice,
      };
      onListingUpdated?.(nextChecked);
      if (data.note) setPeerNote(data.note);
    } catch (err) {
      onListingUpdated?.({
        ...listing,
        peersChecked: true,
        peersCheckedAtIso: new Date().toISOString(),
      });
      setPeerNote(
        err instanceof Error ? err.message : 'Sunucu emsal taraması yapılamadı; yerel havuz kıyaslandı.'
      );
    } finally {
      setRunningPeerTest(false);
    }
  };

  const handleOperaPeerCompare = () => {
    if (!comparableLinks) return;
    setPeerTestOpen(true);
    window.postMessage(
      {
        source: 'egeoto-opera-compare-peers',
        urls: [comparableLinks.sahibindenUrl, comparableLinks.arabamUrl],
        modelLabel: `${listing.brandModel} (${listing.year})`,
      },
      '*'
    );
    setPeerNote(
      `Opera Köprüsü açıksa ${comparableLinks.modelQuery} (${comparableLinks.yearMin}–${comparableLinks.yearMax}) için en ucuz Sahibinden & Arabam emsalleri arka planda çekilip puanlara eklenecektir.`
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
    >
      <div className="w-full max-w-xl bg-white h-full overflow-y-auto border-l border-slate-200 flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 sticky top-0 bg-white z-10">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
              <span>{listing.platform.toUpperCase()}</span>
              {listing.listingNo && (
                <span className="font-mono text-slate-700 font-semibold">
                  · İlan No: #{listing.listingNo}
                </span>
              )}
              <span>
                · {listing.city} / {listing.district} · {listing.listingDateStr}
              </span>
              {listing.rawDetailsFetched && (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  · <CheckCircle2 className="w-3.5 h-3.5" /> İç Detay
                </span>
              )}
              {listing.peersChecked && (
                <span className="inline-flex items-center gap-1 font-semibold text-indigo-700">
                  · <CheckCircle2 className="w-3.5 h-3.5" /> Emsal
                </span>
              )}
            </div>
            <h2
              id="drawer-title"
              className="text-lg font-bold text-slate-900 mt-1 leading-snug"
            >
              {listing.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Detay panelini kapat"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6 flex-1">
          {/* Top Score + Net Cost Row */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pb-6 border-b border-slate-200">
            <div>
              <div className="text-xs text-slate-500">F/P Skoru</div>
              <div className="font-mono text-3xl font-bold text-slate-900 tabular-nums mt-0.5">
                {listing.scoreTotal}
                <span className="text-sm font-normal text-slate-400">/100</span>
              </div>
              {b.disqualifiedReason && (
                <div className="text-xs font-medium text-red-700 mt-1">
                  Kriter Dışı / Riskli
                </div>
              )}
            </div>

            <div>
              <div className="text-xs text-slate-500">İlan Fiyatı</div>
              <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-1">
                {listing.price.toLocaleString('tr-TR')} TL
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                Emsal: {listing.estimatedMarketValue.toLocaleString('tr-TR')} TL
                {listing.peerCount && listing.peerCount >= 2
                  ? ` (${listing.peerCount} benzer)`
                  : ''}
              </div>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <div className="text-xs text-slate-500">Net Gerçek Maliyet</div>
              <div className="font-mono text-lg font-semibold text-blue-700 tabular-nums mt-1">
                {b.netCost.toLocaleString('tr-TR')} TL
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                +{listing.estimatedExpense.toLocaleString('tr-TR')} TL masraf
              </div>
            </div>
          </div>

          {/* Live Detail Fetch & External Link Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <span className="text-xs text-slate-600 flex items-center gap-1.5">
              {listing.rawDetailsFetched ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span className="font-semibold text-emerald-700">Denetlendi</span>
                  <span className="text-slate-500">— İç ekspertiz ve açıklama okundu.</span>
                </>
              ) : (
                'Ön tarama — "İç Detayları Yenile" ile tam detay denetlenebilir.'
              )}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={runningPeerTest}
                onClick={handleRunPeerCompare}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 rounded-lg hover:bg-indigo-100 disabled:opacity-60 transition-colors"
              >
                <Scale className={`w-3.5 h-3.5 ${runningPeerTest ? 'animate-pulse' : ''}`} />
                {runningPeerTest ? 'Kıyaslanıyor...' : 'Emsal Testi (En Ucuz Muadiller)'}
              </button>
              <a
                href={resolveListingUrl(listing)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onVisitListing?.(listing)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                İlana Git
              </a>
              {listing.sourceUrl && (
                <button
                  type="button"
                  disabled={fetchingDetail}
                  onClick={handleFetchDetails}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 disabled:opacity-60 transition-colors"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${fetchingDetail ? 'animate-spin' : ''}`}
                  />
                  {fetchingDetail ? 'Çekiliyor...' : 'İç Detayları Yenile'}
                </button>
              )}
            </div>
          </div>

          {detailMessage && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
              {detailMessage}
            </div>
          )}

          {peerTestOpen && comparableLinks && (
            <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Yakın Model & KM Emsal Testi ({comparableLinks.modelQuery} · {comparableLinks.yearMin}–{comparableLinks.yearMax} · {(comparableLinks.kmMin / 1000).toFixed(0)}k–{(comparableLinks.kmMax / 1000).toFixed(0)}k km)
                  </div>
                  {activePeerResult && activePeerResult.totalMatchedCount > 0 ? (
                    <div className="text-xs text-slate-700 mt-0.5">
                      Benzer temiz {activePeerResult.totalMatchedCount} araç içinde{' '}
                      <span className="font-semibold text-indigo-800">
                        en ucuz {activePeerResult.rankAmongPeers}. sırada
                      </span>
                      {activePeerResult.diffFromCheapest !== null && (
                        <span>
                          {' '}
                          · En ucuz muadile göre:{' '}
                          <span
                            className={`font-mono font-semibold ${
                              activePeerResult.diffFromCheapest <= 0
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {activePeerResult.diffFromCheapest <= 0 ? '' : '+'}
                            {activePeerResult.diffFromCheapest.toLocaleString('tr-TR')} TL
                          </span>
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-600 mt-0.5">
                      Aşağıdaki en ucuz muadil linklerini açarak Türkiye geneli yakın model & KM ilanlarını doğrudan karşılaştırabilirsiniz.
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <a
                    href={comparableLinks.sahibindenUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                  >
                    Sahibinden En Ucuzlar
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={comparableLinks.arabamUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                  >
                    Arabam En Ucuzlar
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={handleOperaPeerCompare}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-indigo-700 rounded-md hover:bg-indigo-800"
                  >
                    <Globe className="w-3 h-3" />
                    Opera ile Muadilleri Çek
                  </button>
                </div>
              </div>

              {peerNote && (
                <div className="text-xs text-indigo-900 bg-white/80 border border-indigo-100 rounded-md px-2.5 py-1.5">
                  {peerNote}
                </div>
              )}

              {activePeerResult && activePeerResult.peers.length > 0 && (
                <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <th className="py-2 px-2.5">Muadil Araç</th>
                        <th className="py-2 px-2 text-right">KM</th>
                        <th className="py-2 px-2 text-right">Fiyat</th>
                        <th className="py-2 px-2 text-right">Fark</th>
                        <th className="py-2 px-2.5 text-right">Link</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activePeerResult.peers.map((peer) => {
                        const diff = peer.price - listing.price;
                        return (
                          <tr key={peer.id} className="hover:bg-slate-50">
                            <td className="py-2 px-2.5 max-w-[190px]">
                              <div className="font-medium text-slate-900 truncate">
                                {peer.year} {peer.brandModel}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {peer.platform} · {peer.city}
                              </div>
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                              {Math.round(peer.mileageKm / 1000)}k
                            </td>
                            <td className="py-2 px-2 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                              {peer.price.toLocaleString('tr-TR')} TL
                            </td>
                            <td
                              className={`py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap ${
                                diff < 0 ? 'text-red-700' : 'text-emerald-700'
                              }`}
                            >
                              {diff > 0 ? '+' : ''}
                              {Math.round(diff / 1000)}k
                            </td>
                            <td className="py-2 px-2.5 text-right whitespace-nowrap">
                              <a
                                href={resolveListingUrl(peer)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium"
                              >
                                Gör
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {b.disqualifiedReason && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
              {b.disqualifiedReason}
            </div>
          )}

          {b.eligibilityNotes.length > 0 && !b.disqualifiedReason && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
              Uyarı: {b.eligibilityNotes.join(' · ')}
            </div>
          )}

          {/* Usta Galerici Analizi & Kâr Hedefi */}
          {listing.dealerAnalysis && (
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">
                  Usta Galerici Analizi & Kâr Hedefi
                </span>
                <span
                  className={`text-xs font-bold ${
                    listing.dealerAnalysis.dealerCall === 'KESİN AL / PAZARLIĞA OTUR'
                      ? 'text-emerald-700'
                      : listing.dealerAnalysis.dealerCall === 'PAZARLIKLA ALINIR'
                        ? 'text-blue-700'
                        : listing.dealerAnalysis.dealerCall === 'SINIRDA / RİSKLİ'
                          ? 'text-amber-700'
                          : 'text-red-700'
                  }`}
                >
                  {listing.dealerAnalysis.dealerCall}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Hızlı Satış (15–30g)</div>
                  <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                    {listing.dealerAnalysis.quickSalePrice.toLocaleString('tr-TR')} TL
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Tavan Alış Fiyatı</div>
                  <div className="font-mono font-semibold text-blue-700 tabular-nums mt-0.5">
                    {listing.dealerAnalysis.maxBuyPrice.toLocaleString('tr-TR')} TL
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Net Kâr (İlan / Pazarlık)</div>
                  <div
                    className={`font-mono font-semibold tabular-nums mt-0.5 ${
                      listing.dealerAnalysis.projectedNetProfit >= 0
                        ? 'text-emerald-700'
                        : 'text-red-700'
                    }`}
                  >
                    {Math.round(listing.dealerAnalysis.projectedNetProfit / 1000)}k /{' '}
                    {Math.round(listing.dealerAnalysis.targetNetProfitAtBargain / 1000)}k TL
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Likidite Hızı</div>
                  <div className="font-medium text-slate-900 mt-0.5">
                    {listing.dealerAnalysis.liquidityGrade}
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-700 leading-relaxed pt-1 border-t border-slate-200/80">
                {listing.dealerAnalysis.dealerVerdict}
              </p>
            </div>
          )}

          {/* 5-Dimension Breakdown */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              100 Puan Kırılımı
            </h3>
            <div className="space-y-2.5">
              {rows.map((r) => {
                const pct = r.max > 0 ? Math.round((r.val / r.max) * 100) : 0;
                return (
                  <div key={r.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-700">{r.label}</span>
                      <span className="font-mono font-medium text-slate-900 tabular-nums">
                        {r.val} / {r.max}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-700 rounded-full transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Expert Commentary */}
          <div className="space-y-4 pt-4 border-t border-slate-200">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Uzman Yorumu</h3>
              <p className="text-sm text-slate-700 mt-1 leading-relaxed">
                {listing.verdict}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-xs font-semibold text-slate-700 mb-1">
                  Hasar & Kaporta
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {listing.damageSummary}
                </p>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700 mb-1">
                  Tahmini Masraflar
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {listing.expenseSummary}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="text-xs font-semibold text-emerald-700 mb-1.5">
                  Güçlü Yönler
                </div>
                <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                  {(listing.pros.length > 0 ? listing.pros : ['Veri yok']).map(
                    (p, i) => (
                      <li key={i}>{p}</li>
                    )
                  )}
                </ul>
              </div>
              <div>
                <div className="text-xs font-semibold text-red-700 mb-1.5">
                  Dikkat Edilecekler
                </div>
                <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                  {(listing.cons.length > 0
                    ? listing.cons
                    : ['Kritik eksi belirtilmedi']
                  ).map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Personal Tracking & Notes */}
          <div className="space-y-3 pt-4 border-t border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              Kişisel Takip & Notun
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="watch-status-select"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Durum
                </label>
                <select
                  id="watch-status-select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as WatchStatus)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {WATCH_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end">
                <a
                  href={resolveListingUrl(listing)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onVisitListing?.(listing)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  Orijinal İlanı Aç
                </a>
              </div>
            </div>

            <div>
              <label
                htmlFor="personal-note-input"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Satıcı görüşmesi / Eksper notu
              </label>
              <textarea
                id="personal-note-input"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Örn: Son fiyat 460k dedi, Pazar günü ekspertize gidilecek..."
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => onDelete(listing.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Listeden Sil
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
              >
                {savedNotice ? (
                  <>
                    <Check className="w-4 h-4" />
                    Kaydedildi
                  </>
                ) : saving ? (
                  'Kaydediliyor...'
                ) : (
                  'Notu Kaydet'
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
