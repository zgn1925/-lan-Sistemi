import React, { useState } from 'react';
import { Link2, Calculator, AlertCircle, CheckCircle2 } from 'lucide-react';
import type {
  AnalyzedListing,
  ListingInput,
  PlatformId,
  RadarPreferences,
} from '../types/radar';
import { AEGEAN_CITIES, scoreListing } from '../utils/scoring';
import { evaluateDealerEconomics } from '../utils/dealerEconomics';
import { fetchApiJson } from '../utils/safeFetchJson';

interface AnalyzerViewProps {
  preferences: RadarPreferences;
  initialUrl?: string;
  initialRawText?: string;
  onAnalyzed: (listing: AnalyzedListing) => Promise<void>;
}

const SAMPLE_TEMPLATES: Record<'arabam' | 'sahibinden', { url: string; text: string }> = {
  arabam: {
    url: 'https://www.arabam.com/ilan/sahibinden-satilik-renault-symbol-1-5-dci-joy',
    text: `2016 Renault Symbol 1.5 dCi Joy
428.000 TL
İzmir / Karşıyaka
146.000 km · Dizel · Manuel
İlan Tarihi: Dün
Açıklama: Ağır hasar kaydı yoktur. Sadece sağ ön çamurluk ve kaput ucu lokal boyalı, değişen yok. Tramer 4.800 TL. Lastikler %70, 10 bin bakımı yeni yapıldı. Muayene 2027 sonu.`,
  },
  sahibinden: {
    url: 'https://www.sahibinden.com/ilan/vasita-otomobil-hyundai-i20',
    text: `2015 Hyundai i20 1.4 CRDi Jump Hatasız
485.000 TL
Aydın / Kuşadası
129.000 km · Dizel · Manuel
1 gün önce
Değişensiz, boyasız, tramersiz. Ağır hasar kaydı kesinlikle yoktur. Triger zinciri ve baskı balata 120 binde değişti. Masrafsız binilecek araç.`,
  },
};

export function AnalyzerView({
  preferences,
  initialUrl = '',
  initialRawText = '',
  onAnalyzed,
}: AnalyzerViewProps) {
  const [mode, setMode] = useState<'ai' | 'manual'>('ai');
  const [url, setUrl] = useState(initialUrl);
  const [rawText, setRawText] = useState(initialRawText);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    listing: AnalyzedListing;
    fetchNote?: string;
  } | null>(null);

  // Manual form state
  const [mPlatform, setMPlatform] = useState<PlatformId>('arabam');
  const [mTitle, setMTitle] = useState('');
  const [mBrandModel, setMBrandModel] = useState('');
  const [mYear, setMYear] = useState(2015);
  const [mPrice, setMPrice] = useState(440000);
  const [mMarket, setMMarket] = useState(480000);
  const [mExpense, setMExpense] = useState(8000);
  const [mKm, setMKm] = useState(145000);
  const [mCity, setMCity] = useState('İzmir');
  const [mDistrict, setMDistrict] = useState('Bornova');
  const [mDaysAgo, setMDaysAgo] = useState(1);
  const [mTramer, setMTramer] = useState(0);
  const [mPainted, setMPainted] = useState(1);
  const [mReplaced, setMReplaced] = useState(0);
  const [mHeavy, setMHeavy] = useState(false);
  const [mNotes, setMNotes] = useState('');

  const handleAiAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!url.trim() && !rawText.trim()) {
      setErrorMsg('Lütfen analiz edilecek bir ilan linki (URL) veya ilan metni girin.');
      return;
    }

    setLoading(true);
    try {
      const data = await fetchApiJson<{
        listing: AnalyzedListing;
        fetchNote?: string;
      }>(
        '/api/analyze',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: url.trim(),
            rawText: rawText.trim(),
            preferences,
          }),
        },
        'İlan analiz edilemedi.'
      );
      await onAnalyzed(data.listing);
      setLastResult({ listing: data.listing, fetchNote: data.fetchNote });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Analiz sırasında beklenmeyen bir hata oluştu.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!mTitle.trim() && !mBrandModel.trim()) {
      setErrorMsg('Lütfen araç başlığı veya marka/model bilgisi girin.');
      return;
    }
    if (mPrice <= 0) {
      setErrorMsg('Lütfen geçerli bir satış fiyatı girin.');
      return;
    }

    const input: ListingInput = {
      platform: mPlatform,
      sourceUrl: '',
      title: mTitle.trim() || `${mYear} ${mBrandModel.trim()}`,
      brandModel: mBrandModel.trim() || mTitle.trim(),
      year: Number(mYear),
      price: Number(mPrice),
      estimatedMarketValue: Number(mMarket) || Number(mPrice),
      estimatedExpense: Math.max(0, Number(mExpense)),
      mileageKm: Math.max(0, Number(mKm)),
      fuelType: 'Dizel / Benzin',
      transmission: 'Manuel',
      city: mCity,
      district: mDistrict.trim() || 'Merkez',
      listingDateStr: mDaysAgo === 0 ? 'Bugün' : `${mDaysAgo} gün önce`,
      daysAgo: Number(mDaysAgo),
      heavyDamage: mHeavy,
      tramerAmount: Math.max(0, Number(mTramer)),
      paintedPartsCount: Math.max(0, Number(mPainted)),
      replacedPartsCount: Math.max(0, Number(mReplaced)),
      damageSummary: mHeavy
        ? 'Ağır hasar kayıtlı işaretlendi.'
        : `${mReplaced} değişen, ${mPainted} boya, ${mTramer.toLocaleString('tr-TR')} TL tramer.`,
      expenseSummary:
        mNotes.trim() ||
        `Tahmini ${mExpense.toLocaleString('tr-TR')} TL bakım/masraf öngörüldü.`,
      verdict: mHeavy
        ? 'Ağır hasar kriteri nedeniyle elendi.'
        : 'Manuel ekspertiz verileriyle 100 üzerinden puanlandı.',
      pros: mHeavy ? [] : ['Kriterlere göre manuel doğrulandı'],
      cons: mHeavy ? ['Ağır hasar kaydı'] : [],
    };

    const { distanceKm, breakdown } = scoreListing(input, preferences);
    const dealerAnalysis = evaluateDealerEconomics(input, preferences);
    const nowIso = new Date().toISOString();
    const listing: AnalyzedListing = {
      ...input,
      id: `man-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      distanceKm,
      scoreTotal: breakdown.total,
      scoreBreakdown: breakdown,
      dealerAnalysis,
      watchStatus: breakdown.disqualifiedReason ? 'elendi' : 'yeni',
      personalNote: mNotes.trim(),
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };

    await onAnalyzed(listing);
    setLastResult({
      listing,
      fetchNote: 'Manuel ekspertiz verileriyle yerel olarak puanlandı.',
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 headline-balance">
            Çoklu Platform İlan Analizi
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Sahibinden.com ve Arabam.com ilanlarının linkini veya kopya metnini yapıştırın; hasar, masraf, mesafe ve F/P puanı 100 üzerinden hesaplansın.
          </p>
        </div>

        <div className="inline-flex p-1 bg-slate-100 rounded-lg shrink-0 self-start">
          <button
            type="button"
            onClick={() => setMode('ai')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'ai'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            Link / Metin Çözümleyici
          </button>
          <button
            type="button"
            onClick={() => setMode('manual')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'manual'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            Hızlı Manuel Hesap
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 text-sm text-red-800"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>{errorMsg}</div>
        </div>
      )}

      {mode === 'ai' ? (
        <form
          onSubmit={handleAiAnalyze}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <span className="text-xs font-medium text-slate-600">
              Platform testi için tek tıkla örnek ilan doldur:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['arabam', 'Arabam.com Örneği'],
                  ['sahibinden', 'Sahibinden Örneği'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setUrl(SAMPLE_TEMPLATES[key].url);
                    setRawText(SAMPLE_TEMPLATES[key].text);
                    setErrorMsg(null);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="analyzer-url"
              className="block text-sm font-medium text-slate-800 mb-1.5"
            >
              İlan Linki (Sahibinden.com veya Arabam.com URL)
            </label>
            <input
              id="analyzer-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.arabam.com/ilan/... veya https://www.sahibinden.com/ilan/..."
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
            <p className="text-xs text-slate-500 mt-1.5">
              Arabam.com sayfalarındaki JSON-LD / Next.js verileri otomatik okunur; bot koruması varsa aşağıya ilan açıklamasını yapıştırabilirsiniz.
            </p>
          </div>

          <div>
            <label
              htmlFor="analyzer-raw-text"
              className="block text-sm font-medium text-slate-800 mb-1.5"
            >
              İlan Metni / Sayfa Kopyası (Opsiyonel ama %100 kesin sonuç verir)
            </label>
            <textarea
              id="analyzer-raw-text"
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="İlan sayfasında Ctrl+A -> Ctrl+C yapıp buraya yapıştırabilirsiniz. Fiyat, km, tramer, boya/değişen, il/ilçe ve satıcı notundaki tüm masraflar otomatik çıkarılır..."
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setUrl('');
                setRawText('');
                setErrorMsg(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Temizle
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
            >
              {loading ? 'Analiz Ediliyor...' : '100 Üzerinden Analiz Et'}
            </button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={handleManualSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="m-platform"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Platform
              </label>
              <select
                id="m-platform"
                value={mPlatform}
                onChange={(e) => setMPlatform(e.target.value as PlatformId)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="sahibinden">Sahibinden</option>
                <option value="arabam">Arabam.com</option>
                <option value="manuel">Diğer / Manuel</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="m-brand"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Marka & Model
              </label>
              <input
                id="m-brand"
                type="text"
                value={mBrandModel}
                onChange={(e) => setMBrandModel(e.target.value)}
                placeholder="Örn: Renault Clio 1.5 dCi"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor="m-title"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                İlan Başlığı
              </label>
              <input
                id="m-title"
                type="text"
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                placeholder="Örn: İlk Sahibinden Bakımlı"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label
                htmlFor="m-year"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Model Yılı
              </label>
              <input
                id="m-year"
                type="number"
                value={mYear}
                onChange={(e) => setMYear(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor="m-price"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                İlan Fiyatı (TL)
              </label>
              <input
                id="m-price"
                type="number"
                value={mPrice}
                onChange={(e) => setMPrice(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor="m-market"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Emsal Piyasa (TL)
              </label>
              <input
                id="m-market"
                type="number"
                value={mMarket}
                onChange={(e) => setMMarket(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor="m-expense"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Tahmini Masraf (TL)
              </label>
              <input
                id="m-expense"
                type="number"
                value={mExpense}
                onChange={(e) => setMExpense(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label
                htmlFor="m-km"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Kilometre
              </label>
              <input
                id="m-km"
                type="number"
                value={mKm}
                onChange={(e) => setMKm(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor="m-city"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                İl
              </label>
              <select
                id="m-city"
                value={mCity}
                onChange={(e) => setMCity(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                {AEGEAN_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="m-district"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                İlçe
              </label>
              <input
                id="m-district"
                type="text"
                value={mDistrict}
                onChange={(e) => setMDistrict(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor="m-days"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Kaç Gün Önce?
              </label>
              <input
                id="m-days"
                type="number"
                min={0}
                max={30}
                value={mDaysAgo}
                onChange={(e) => setMDaysAgo(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 items-end">
            <div>
              <label
                htmlFor="m-tramer"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Tramer (TL)
              </label>
              <input
                id="m-tramer"
                type="number"
                value={mTramer}
                onChange={(e) => setMTramer(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor="m-painted"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Boyalı Parça
              </label>
              <input
                id="m-painted"
                type="number"
                min={0}
                value={mPainted}
                onChange={(e) => setMPainted(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label
                htmlFor="m-replaced"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Değişen Parça
              </label>
              <input
                id="m-replaced"
                type="number"
                min={0}
                value={mReplaced}
                onChange={(e) => setMReplaced(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <label className="inline-flex items-center gap-2 py-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={mHeavy}
                onChange={(e) => setMHeavy(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-red-700"
              />
              <span>Ağır Hasar Kayıtlı</span>
            </label>
          </div>

          <div>
            <label
              htmlFor="m-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Masraf / Kişisel Eksper Notu
            </label>
            <input
              id="m-notes"
              type="text"
              value={mNotes}
              onChange={(e) => setMNotes(e.target.value)}
              placeholder="Örn: Ön lastikler değişecek, baskı balata iyi"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
            >
              Puanı Hesapla ve Radara Ekle
            </button>
          </div>
        </form>
      )}

      {lastResult && (
        <div className="bg-white border border-emerald-200 rounded-xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {lastResult.listing.brandModel} ({lastResult.listing.year}) radara eklendi
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {lastResult.fetchNote || lastResult.listing.verdict}
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {lastResult.listing.scoreTotal}/100
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                Net: {lastResult.listing.scoreBreakdown.netCost.toLocaleString('tr-TR')} TL
              </div>
            </div>
          </div>
          <p className="text-sm text-slate-700">{lastResult.listing.verdict}</p>
          {lastResult.listing.dealerAnalysis && (
            <div className="pt-3 border-t border-slate-100 text-xs text-slate-700 space-y-1">
              <div className="font-semibold text-slate-900">
                Usta Galerici Görüşü: {lastResult.listing.dealerAnalysis.dealerCall} · Net Kâr:{' '}
                <span className="font-mono text-emerald-700">
                  {lastResult.listing.dealerAnalysis.projectedNetProfit.toLocaleString('tr-TR')} TL
                </span>{' '}
                · Tavan Alış:{' '}
                <span className="font-mono">
                  {lastResult.listing.dealerAnalysis.maxBuyPrice.toLocaleString('tr-TR')} TL
                </span>
              </div>
              <p>{lastResult.listing.dealerAnalysis.dealerVerdict}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
