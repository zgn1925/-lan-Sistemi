import React, { useState } from 'react';
import {
  ExternalLink,
  Search,
  AlertCircle,
  ArrowRight,
  ClipboardPaste,
  Radar,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import type {
  AnalyzedListing,
  DiscoveredCandidate,
  PlatformId,
  RadarPreferences,
  SweepPlatformReport,
} from '../types/radar';
import { buildPlatformSearchLinks } from '../utils/scoring';
import { fetchApiJson } from '../utils/safeFetchJson';

interface DiscoveryViewProps {
  preferences: RadarPreferences;
  onImportCandidate: (candidate: DiscoveredCandidate) => void;
  onAddPoolListings: (listings: AnalyzedListing[], sourceLabel: string) => number;
}

export function DiscoveryView({
  preferences,
  onImportCandidate,
  onAddPoolListings,
}: DiscoveryViewProps) {
  const [brandHint, setBrandHint] = useState('');
  const [sweepLoading, setSweepLoading] = useState(false);
  const [sweepError, setSweepError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<DiscoveredCandidate[]>([]);
  const [platformReports, setPlatformReports] = useState<SweepPlatformReport[]>([]);
  const [citations, setCitations] = useState<Array<{ url: string; title: string }>>([]);
  const [marketAdvice, setMarketAdvice] = useState('');
  const [sweepAddedCount, setSweepAddedCount] = useState<number | null>(null);

  // Bulk paste importer state
  const [bulkPlatform, setBulkPlatform] = useState<'auto' | PlatformId>('auto');
  const [bulkText, setBulkText] = useState('');
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkSummary, setBulkSummary] = useState<string | null>(null);

  const platformLinks = buildPlatformSearchLinks(preferences);

  const handleSweep = async (e: React.FormEvent) => {
    e.preventDefault();
    setSweepLoading(true);
    setSweepError(null);
    setSweepAddedCount(null);

    try {
      const data = await fetchApiJson<{
        listings?: AnalyzedListing[];
        candidates?: DiscoveredCandidate[];
        platformReports?: SweepPlatformReport[];
        citations?: Array<{ url: string; title: string }>;
        marketAdvice?: string;
      }>(
        '/api/scout/sweep',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            preferences,
            brandHint,
          }),
        },
        'Çoklu platform taraması tamamlanamadı.'
      );

      const returnedListings = data.listings ?? [];
      setCandidates(data.candidates ?? []);
      setPlatformReports(data.platformReports ?? []);
      setCitations(data.citations ?? []);
      setMarketAdvice(data.marketAdvice ?? '');

      if (returnedListings.length > 0) {
        const added = onAddPoolListings(returnedListings, 'Canlı Tarama');
        setSweepAddedCount(added);
      } else {
        setSweepAddedCount(0);
      }
    } catch (err) {
      setSweepError(
        err instanceof Error
          ? err.message
          : 'Canlı tarama sırasında bir hata oluştu.'
      );
    } finally {
      setSweepLoading(false);
    }
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkText.trim()) return;

    setBulkLoading(true);
    setBulkError(null);
    setBulkSummary(null);

    try {
      const data = await fetchApiJson<{
        listings?: AnalyzedListing[];
        peerGroupsLearned?: number;
      }>(
        '/api/scout/bulk-import',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rawBulkText: bulkText,
            platformHint: bulkPlatform,
            preferences,
          }),
        },
        'Toplu aktarım başarısız oldu.'
      );

      const importedListings = data.listings ?? [];
      const added = onAddPoolListings(importedListings, 'Toplu Yapıştırma');
      setBulkSummary(
        `${importedListings.length} ilan çözümlendi (${added} yeni / güncel kayıt havuza eklendi), ${data.peerGroupsLearned ?? 0} araç grubunun emsal fiyatı öğrenildi.`
      );
      setBulkText('');
    } catch (err) {
      setBulkError(
        err instanceof Error ? err.message : 'Toplu aktarım sırasında hata oluştu.'
      );
    } finally {
      setBulkLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 headline-balance">
          Çoklu Platform Keşfi & Toplu Emsal Havuzu
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {preferences.targetCities.join(', ')} için{' '}
          <span className="font-mono tabular-nums">
            {preferences.minPrice.toLocaleString('tr-TR')}–
            {preferences.maxPrice.toLocaleString('tr-TR')} TL
          </span>{' '}
          aralığındaki son {preferences.maxDaysOld} günlük ağır hasarsız ilanları tek tuşla tarayın veya arama sayfalarından yüzlerce ilanı topluca aktarıp emsal medyanlarını öğretin.
        </p>
      </div>

      {/* Section 1: One-Click Multi-Platform Sweep */}
      <form
        onSubmit={handleSweep}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Radar className="w-4 h-4 text-blue-700" />
              Tek Tuşla Çoklu Platform Taraması
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Arabam.com canlı sayfalarını + Sahibinden.com ve Arabam.com web indekslerini paralel tarar, 70.000 km üzeri ve üretimi durmamış ilanları emsalleriyle Radar havuzuna ekler.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="flex-1">
            <label htmlFor="sweep-brand" className="sr-only">
              Marka veya Model Odağı
            </label>
            <input
              id="sweep-brand"
              type="text"
              value={brandHint}
              onChange={(e) => setBrandHint(e.target.value)}
              placeholder="Marka / Model filtresi (Opsiyonel: Örn. Clio, Egea, i20, Polo...)"
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </div>
          <button
            type="submit"
            disabled={sweepLoading}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="w-4 h-4" />
            {sweepLoading
              ? 'Platformlar Taranıyor...'
              : 'Tüm Platformları Tara & İlanları Çek'}
          </button>
        </div>

        {sweepError && (
          <div
            role="alert"
            className="p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{sweepError}</span>
          </div>
        )}

        {platformReports.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
            {platformReports.map((rep) => (
              <div
                key={rep.platform}
                className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    {rep.label}
                  </span>
                  <span
                    className={`text-xs font-semibold font-mono tabular-nums ${
                      rep.status === 'ok'
                        ? 'text-emerald-700'
                        : rep.status === 'partial'
                          ? 'text-amber-700'
                          : 'text-red-700'
                    }`}
                  >
                    {rep.fetchedCount} ilan
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {rep.message}
                </p>
              </div>
            ))}
          </div>
        )}

        {sweepAddedCount !== null && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2 text-xs font-medium text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Tarama tamamlandı: {sweepAddedCount} yeni/güncel ilan Radar havuzuna eklendi ve benzer araçlara göre emsal medyanları yeniden hesaplandı.
            </span>
          </div>
        )}
      </form>

      {/* Section 2: Bulk Copy-Paste Importer for 50-1000+ listings */}
      <form
        onSubmit={handleBulkImport}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ClipboardPaste className="w-4 h-4 text-blue-700" />
              Toplu Sayfa Yapıştırma (100 – 1.000+ İlan İçin)
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Bot koruması olan sayfalarda dahi (özellikle Sahibinden.com), aşağıdaki hazır arama linklerini açıp sayfa içinde{' '}
              <span className="font-mono font-semibold text-slate-800">Ctrl+A → Ctrl+C</span>{' '}
              yaparak buraya yapıştırabilirsiniz. Sistem tüm ilanları, ilan numaralarını, fiyatları ve km değerlerini topluca ayıklayıp gerçek piyasa emsalini öğrenir.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label
              htmlFor="bulk-platform-select"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Kaynak Platform
            </label>
            <select
              id="bulk-platform-select"
              value={bulkPlatform}
              onChange={(e) =>
                setBulkPlatform(e.target.value as 'auto' | PlatformId)
              }
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="auto">Otomatik Algıla</option>
              <option value="sahibinden">Sahibinden.com</option>
              <option value="arabam">Arabam.com</option>
            </select>
          </div>

          <div className="sm:col-span-3 flex items-end justify-end">
            <span className="text-xs text-slate-500">
              Birden fazla sayfayı art arda yapıştırabilirsiniz; aynı İlan No otomatik birleştirilir.
            </span>
          </div>
        </div>

        <div>
          <label htmlFor="bulk-paste-input" className="sr-only">
            Toplu ilan listesi metni
          </label>
          <textarea
            id="bulk-paste-input"
            rows={5}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={`Arama sonuçlarından kopyaladığınız satırları buraya yapıştırın...\nÖrnek:\n2016 Renault Clio 1.5 dCi Touch | 465.000 TL | 142.000 km | İzmir Bornova | Bugün | İlan No: 1219482710\n2015 Fiat Egea 1.3 Multijet Easy | 438.000 TL | 168.000 km | Manisa Yunusemre | Dün | İlan No: 1219485112`}
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>
              Ağır hasarlı satırlar otomatik işaretlenip F/P rekoru dışında bırakılır.
            </span>
          </div>
          <button
            type="submit"
            disabled={bulkLoading || !bulkText.trim()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {bulkLoading ? 'Çözümleniyor...' : 'Toplu İlanları Çözümle & Emsal Öğren'}
          </button>
        </div>

        {bulkError && (
          <div
            role="alert"
            className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800"
          >
            {bulkError}
          </div>
        )}

        {bulkSummary && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{bulkSummary}</span>
          </div>
        )}
      </form>

      {/* Section 3: Pre-Filtered Direct Platform Launch Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {platformLinks.map((link) => (
          <div
            key={link.platform}
            className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-blue-700">
                Hazır Filtreli Arama
              </div>
              <h2 className="text-base font-bold text-slate-900">{link.label}</h2>
              <p className="text-xs text-slate-600">{link.description}</p>
              <p className="text-xs text-slate-500 pt-1 leading-relaxed">
                {link.strategyNote}
              </p>
            </div>

            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
            >
              <span>Canlı İlanları Aç</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        ))}
      </div>

      {/* Section 4: Discovered Candidates List */}
      {(candidates.length > 0 || marketAdvice) && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          {marketAdvice && (
            <div className="pb-4 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                Güncel Piyasa Özeti
              </h3>
              <p className="text-sm text-slate-700 mt-1 leading-relaxed">
                {marketAdvice}
              </p>
            </div>
          )}

          <div className="divide-y divide-slate-100">
            {candidates.slice(0, 40).map((item) => (
              <div
                key={item.id}
                className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">
                      {item.platform.toUpperCase()}
                    </span>
                    {item.listingNo && (
                      <span className="font-mono text-slate-600">
                        {' '}
                        · #{item.listingNo}
                      </span>
                    )}
                    {' · '}
                    {item.city}
                    {item.district ? `/${item.district}` : ''} · {item.publishedHint}
                    {item.heavyDamageRisk && (
                      <span className="text-red-700 font-semibold">
                        {' '}
                        · Ağır Hasar Riski
                      </span>
                    )}
                  </div>
                  <div className="font-semibold text-slate-900 truncate">
                    {item.title}
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2">
                    {item.snippet}
                  </p>
                  <div className="text-xs text-slate-500 font-mono tabular-nums flex flex-wrap gap-3 pt-0.5">
                    {item.priceHint && (
                      <span>{item.priceHint.toLocaleString('tr-TR')} TL</span>
                    )}
                    {item.yearHint && <span>{item.yearHint} Model</span>}
                    {item.kmHint && (
                      <span>{item.kmHint.toLocaleString('tr-TR')} km</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.url && (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
                    >
                      Aç <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onImportCandidate(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
                  >
                    100 Puanla İncele
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {citations.length > 0 && (
            <div className="pt-4 border-t border-slate-100">
              <div className="text-xs font-medium text-slate-500 mb-2">
                Doğrulanan Web Kaynakları
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                {citations.slice(0, 8).map((c) => (
                  <a
                    key={c.url}
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-700 hover:underline truncate max-w-[260px]"
                  >
                    {c.title || c.url}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
