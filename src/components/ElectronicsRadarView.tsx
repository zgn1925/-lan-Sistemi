import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  FileSpreadsheet,
  Gamepad2,
  Laptop,
  Play,
  Search,
  ShieldAlert,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ElectronicsCategory,
  ElectronicsCity,
  ElectronicsListing,
  ElectronicsPlatform,
  ElectronicsSearchLink,
  ElectronicsWatchStatus,
} from '../types/electronics';
import {
  buildElectronicsSearchLinks,
  CATEGORY_LABELS,
  ELECTRONICS_CITIES,
  resolveElectronicsListingUrl,
} from '../utils/electronics';
import { exportElectronicsToExcel } from '../utils/excelExport';
import { fetchApiJson } from '../utils/safeFetchJson';

type ElecSortKey = 'profit' | 'roi' | 'score' | 'diff' | 'price';
type ElecCityFilter = 'all' | 'izmir_didim' | ElectronicsCity;

function CategoryIcon({ cat, className }: { cat: ElectronicsCategory; className?: string }) {
  switch (cat) {
    case 'telefon':
      return <Smartphone className={className} />;
    case 'playstation':
      return <Gamepad2 className={className} />;
    case 'bilgisayar':
      return <Laptop className={className} />;
  }
}

export function ElectronicsRadarView() {
  const [items, setItems] = useState<ElectronicsListing[]>([]);
  const [searchLinks, setSearchLinks] = useState<ElectronicsSearchLink[]>(() =>
    buildElectronicsSearchLinks()
  );
  const [loading, setLoading] = useState(true);
  const [scanningMode, setScanningMode] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [categoryFilter, setCategoryFilter] = useState<'all' | ElectronicsCategory>('all');
  const [cityFilter, setCityFilter] = useState<ElecCityFilter>('all');
  const [platformFilter, setPlatformFilter] = useState<'all' | ElectronicsPlatform>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<ElecSortKey>('profit');

  // Bulk Import Panel
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importText, setImportText] = useState('');
  const [importPlatform, setImportPlatform] = useState<ElectronicsPlatform | 'auto'>('auto');
  const [importCategory, setImportCategory] = useState<ElectronicsCategory | 'auto'>('auto');
  const [importCity, setImportCity] = useState<'' | ElectronicsCity>('');
  const [importing, setImporting] = useState(false);

  // Selected Detail Drawer
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState('');
  const [draftStatus, setDraftStatus] = useState<ElectronicsWatchStatus>('yeni');
  const [savingItem, setSavingItem] = useState(false);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) ?? null,
    [items, selectedId]
  );

  useEffect(() => {
    if (selectedItem) {
      setDraftNote(selectedItem.personalNote || '');
      setDraftStatus(selectedItem.watchStatus);
    }
  }, [selectedItem]);

  const loadPool = async () => {
    try {
      const data = await fetchApiJson<{
        listings?: ElectronicsListing[];
        searchLinks?: ElectronicsSearchLink[];
      }>('/api/electronics/pool', undefined, 'Elektronik havuz alınamadı.');
      setItems(Array.isArray(data.listings) ? data.listings : []);
      if (Array.isArray(data.searchLinks) && data.searchLinks.length > 0) {
        setSearchLinks(data.searchLinks);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Havuz yüklenemedi.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPool();
    const timer = setInterval(loadPool, 20000);
    return () => clearInterval(timer);
  }, []);

  const triggerScan = async (mode: 'all' | 'letgo-izmir' | 'letgo-didim' | 'sahibinden') => {
    setScanningMode(mode);
    setErrorMsg(null);
    setNotice(null);

    // Trigger Opera Bridge v1.9 in parallel if installed
    window.postMessage(
      { source: 'egeoto-electronics-scan-start', mode },
      '*'
    );

    try {
      const data = await fetchApiJson<{
        foundCount?: number;
        addedCount?: number;
        listings?: ElectronicsListing[];
        message?: string;
      }>(
        '/api/electronics/discover',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode }),
        },
        'Elektronik tarama başlatılamadı.'
      );
      if (Array.isArray(data.listings)) {
        setItems(data.listings);
      }
      setNotice(
        data.message ||
          `Tarama tamamlandı: ${data.foundCount ?? 0} ilan bulundu, ${data.addedCount ?? 0} yeni kayıt eklendi.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Tarama hatası.');
    } finally {
      setScanningMode(null);
    }
  };

  const handleBulkImport = async () => {
    if (!importText.trim()) {
      setErrorMsg('Lütfen kopyalanmış ilan satırlarını yapıştırın.');
      return;
    }
    setImporting(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const data = await fetchApiJson<{
        importedCount?: number;
        addedCount?: number;
        listings?: ElectronicsListing[];
        message?: string;
      }>(
        '/api/electronics/bulk-import',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rawText: importText,
            platformHint: importPlatform,
            categoryHint: importCategory,
            cityFallback: importCity || undefined,
          }),
        },
        'Toplu aktarım başarısız.'
      );
      if (Array.isArray(data.listings)) {
        setItems(data.listings);
      }
      if ((data.importedCount ?? 0) > 0) {
        setImportText('');
        setNotice(
          `${data.importedCount} uygun ilan ayrıştırıldı, ${data.addedCount ?? 0} yeni ürün havuza eklendi.`
        );
      } else {
        setNotice(data.message || 'Kriterlere uyan yeni ilan bulunamadı.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Aktarım hatası.');
    } finally {
      setImporting(false);
    }
  };

  const handleClearPool = async () => {
    setErrorMsg(null);
    try {
      await fetchApiJson('/api/electronics/pool', { method: 'DELETE' }, 'Havuz temizlenemedi.');
      setItems([]);
      setSelectedId(null);
      setNotice('Elektronik havuzu temizlendi.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Temizleme hatası.');
    }
  };

  const handleSaveDetail = async (patch?: Partial<Pick<ElectronicsListing, 'rawDetailsFetched' | 'peersChecked'>>) => {
    if (!selectedItem) return;
    setSavingItem(true);
    try {
      const data = await fetchApiJson<{ listing?: ElectronicsListing }>(
        '/api/electronics/item',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: selectedItem.id,
            watchStatus: draftStatus,
            personalNote: draftNote,
            rawDetailsFetched: patch?.rawDetailsFetched ?? selectedItem.rawDetailsFetched,
            peersChecked: patch?.peersChecked ?? selectedItem.peersChecked,
          }),
        },
        'Not kaydedilemedi.'
      );
      if (data.listing) {
        setItems((prev) => prev.map((x) => (x.id === data.listing!.id ? data.listing! : x)));
      }
      setNotice('Değerlendirme notu ve durum kaydedildi.');
      setTimeout(() => setNotice(null), 3000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Kayıt hatası.');
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      await fetchApiJson(`/api/electronics/item/${encodeURIComponent(id)}`, { method: 'DELETE' }, 'İlan silinemedi.');
      setItems((prev) => prev.filter((x) => x.id !== id));
      setSelectedId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Silme hatası.');
    }
  };

  const handleVerifyPrice = async (id: string) => {
    setVerifyingId(id);
    setErrorMsg(null);
    setNotice(null);
    try {
      const data = await fetchApiJson<{
        verified?: boolean;
        soldRemoved?: boolean;
        message?: string;
        listings?: ElectronicsListing[];
      }>(
        '/api/electronics/verify-price',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id }),
        },
        'Fiyat doğrulaması yapılamadı.'
      );
      if (Array.isArray(data.listings)) {
        setItems(data.listings);
      }
      if (data.soldRemoved && selectedId === id) {
        setSelectedId(null);
      }
      setNotice(data.message || 'Fiyat kontrolü tamamlandı.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Fiyat doğrulama hatası.');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleExportExcel = () => {
    const target = filteredItems.length > 0 ? filteredItems : items;
    if (target.length === 0) {
      setNotice('Excel oluşturmak için önce havuzda en az 1 ilan olmalı.');
      return;
    }
    const count = exportElectronicsToExcel(target);
    setNotice(`${count} elektronik ilan en iyiden kötüye sıralı Excel (.xlsx) dosyası olarak indirildi.`);
    setTimeout(() => setNotice(null), 4000);
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    const out = items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (cityFilter === 'izmir_didim') {
        if (item.city !== 'İzmir' && item.city !== 'Didim') return false;
      } else if (cityFilter !== 'all' && item.city !== cityFilter) {
        return false;
      }
      if (platformFilter !== 'all' && item.platform !== platformFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.brandModel} ${item.storageOrSpec} ${item.city} ${item.district} ${item.verdict} ${item.personalNote}`.toLocaleLowerCase('tr-TR');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...out].sort((a, b) => {
      switch (sortKey) {
        case 'profit':
          return b.estimatedProfit - a.estimatedProfit || b.scoreTotal - a.scoreTotal;
        case 'roi':
          return b.roiPercent - a.roiPercent || b.estimatedProfit - a.estimatedProfit;
        case 'diff':
          return b.marketDiffPercent - a.marketDiffPercent;
        case 'price':
          return a.price - b.price;
        case 'score':
        default:
          return b.scoreTotal - a.scoreTotal || b.estimatedProfit - a.estimatedProfit;
      }
    });
  }, [items, categoryFilter, cityFilter, platformFilter, searchQuery, sortKey]);

  const kpis = useMemo(() => {
    const deals = items.filter((i) => i.dealCall === 'FIRSAT / HEMEN YAZ');
    const top = items.reduce<ElectronicsListing | null>(
      (best, cur) => (!best || cur.scoreTotal > best.scoreTotal ? cur : best),
      null
    );
    return {
      total: items.length,
      deals: deals.length,
      topScore: top?.scoreTotal ?? 0,
      topLabel: top ? `${top.brandModel} (${top.city})` : 'Kayıt yok',
      sahibindenCount: items.filter((i) => i.platform === 'sahibinden').length,
      letgoCount: items.filter((i) => i.platform === 'letgo').length,
    };
  }, [items]);

  const formatTry = (v: number) => `${Math.round(v).toLocaleString('tr-TR')} TL`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 headline-balance">
            Al-Sat Elektronik Radarı (İzmir &amp; Didim · Son 3 Gün)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Yalnızca iPhone 11 ve üstü, PlayStation 5 (PS5) ve Bilgisayar. Sahibinden son 3 gün İzmir &amp; Didim ve Letgo tekil kart fiyat kilidiyle ayrı ayrı taranır; TV, PS4, taksit/aksesuar ve gerçek dışı düşük fiyatlar elenir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {items.length > 0 && (
            <button
              type="button"
              onClick={handleClearPool}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Temizle
            </button>
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel Oluştur
          </button>
          <button
            type="button"
            onClick={() => setShowImportPanel((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            Toplu Aktar
          </button>
        </div>
      </div>

      {/* One-Click Scan Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="text-xs text-slate-600 leading-relaxed">
          <strong className="text-slate-900">Tek Tuşla Tarama:</strong> Opera Köprüsü v1.9 kuruluysa doğrulanmış Sahibinden adresleri (İzmir &amp; Aydın/Didim · Son 3 Gün · iPhone 11+, PS5, Laptop) ve Letgo kategori adresleri (otomatik İzmir / Didim konum çerezi + pop-up kapatma) taranır.
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={scanningMode !== null}
            onClick={() => triggerScan('all')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            {scanningMode === 'all' ? 'Taranıyor...' : 'Tek Tuşla Tara (Tümü)'}
          </button>
          <button
            type="button"
            disabled={scanningMode !== null}
            onClick={() => triggerScan('sahibinden')}
            className="px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap"
          >
            {scanningMode === 'sahibinden' ? 'Sahibinden Taranıyor...' : 'Sahibinden: İzmir + Didim (3 Gün)'}
          </button>
          <button
            type="button"
            disabled={scanningMode !== null}
            onClick={() => triggerScan('letgo-izmir')}
            className="px-3 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 disabled:opacity-60 whitespace-nowrap"
          >
            {scanningMode === 'letgo-izmir' ? 'İzmir Taranıyor...' : 'Letgo: Sadece İzmir'}
          </button>
          <button
            type="button"
            disabled={scanningMode !== null}
            onClick={() => triggerScan('letgo-didim')}
            className="px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 disabled:opacity-60 whitespace-nowrap"
          >
            {scanningMode === 'letgo-didim' ? 'Didim Taranıyor...' : 'Letgo: Sadece Didim'}
          </button>
        </div>
      </section>

      {errorMsg && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-medium text-red-800">
          {errorMsg}
        </div>
      )}
      {notice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-900">
          {notice}
        </div>
      )}

      {/* Bulk Paste Import Panel */}
      {showImportPanel && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              İlan Listesi Metnini Toplu Aktar (iPhone 11+ / PS5 / Bilgisayar)
            </h2>
            <button
              type="button"
              onClick={() => setShowImportPanel(false)}
              aria-label="Toplu aktarım panelini kapat"
              className="p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-slate-600">
            Sahibinden veya Letgo’dan kopyaladığınız ilan satırlarını yapıştırın. TV, PS4 ve altı, iPhone 11 altı, Android telefonlar, taksit/kutu/aksesuar/arızalı ilanlar ve gerçek dışı düşük fiyatlar otomatik elenir.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              aria-label="Platform seçimi"
              value={importPlatform}
              onChange={(e) => setImportPlatform(e.target.value as ElectronicsPlatform | 'auto')}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
            >
              <option value="auto">Platform: Otomatik Algıla</option>
              <option value="sahibinden">Sahibinden</option>
              <option value="letgo">Letgo</option>
              <option value="manuel">Manuel</option>
            </select>
            <select
              aria-label="Kategori seçimi"
              value={importCategory}
              onChange={(e) => setImportCategory(e.target.value as ElectronicsCategory | 'auto')}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
            >
              <option value="auto">Kategori: Otomatik Algıla</option>
              <option value="telefon">Telefon (iPhone 11+)</option>
              <option value="playstation">PlayStation 5</option>
              <option value="bilgisayar">Bilgisayar</option>
            </select>
            <select
              aria-label="Varsayılan şehir"
              value={importCity}
              onChange={(e) => setImportCity(e.target.value as '' | ElectronicsCity)}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
            >
              <option value="">Şehir: Metinden Algıla</option>
              {ELECTRONICS_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={4}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={'Örnek:\niPhone 13 128GB Kutulu Pil 91 | 21.500 TL | Bornova İzmir | Bugün\nPlayStation 5 Slim 1TB Çift Kol | 18.000 TL | Didim | Bugün\nMacBook Air M2 256GB | 26.000 TL | Karşıyaka İzmir | Bugün'}
            className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={importing}
              onClick={handleBulkImport}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              {importing ? 'Ayrıştırılıyor...' : 'Filtrele ve Havuza Ekle'}
            </button>
          </div>
        </section>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Elektronik Havuzu</div>
          <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {kpis.total}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {kpis.sahibindenCount} Sahibinden · {kpis.letgoCount} Letgo
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Piyasa Altı Fırsat</div>
          <div className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">
            {kpis.deals}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Hemen yazılabilir</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">En Yüksek F/P</div>
          <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {kpis.topScore}
            <span className="text-sm font-normal text-slate-400">/100</span>
          </div>
          <div className="text-xs text-slate-600 truncate mt-0.5">{kpis.topLabel}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Kapsam</div>
          <div className="text-sm font-bold text-slate-900 mt-1.5">Son 3 Gün</div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">
            İzmir &amp; Didim Öncelikli · iPhone 11+ &amp; PS5
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full" role="group" aria-label="Elektronik kategori filtresi">
            {(
              [
                ['all', 'Tümü'],
                ['telefon', 'iPhone 11+'],
                ['playstation', 'PlayStation 5'],
                ['bilgisayar', 'Bilgisayar'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCategoryFilter(key)}
                className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  categoryFilter === key
                    ? 'bg-white text-slate-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial min-w-[180px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Ürün veya ilçe ara"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Model, GB, ilçe ara..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
              />
            </div>

            <select
              aria-label="Elektronik şehir filtresi"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value as ElecCityFilter)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">Tüm Şehirler</option>
              <option value="izmir_didim">Sadece İzmir + Didim</option>
              {ELECTRONICS_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Elektronik platform filtresi"
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value as 'all' | ElectronicsPlatform)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">Tüm Platformlar</option>
              <option value="sahibinden">Sahibinden</option>
              <option value="letgo">Letgo</option>
              <option value="manuel">Manuel</option>
            </select>

            <select
              aria-label="Elektronik sıralama ölçütü"
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as ElecSortKey)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="profit">Al-Sat Kâr (En Yüksek)</option>
              <option value="roi">Kâr Oranı (% ROI)</option>
              <option value="score">F/P Puanı (En İyi → Kötü)</option>
              <option value="diff">Piyasa Altı (% En Çok)</option>
              <option value="price">Fiyat (En Düşük)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Results Table & Mobile Cards */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          Elektronik havuz yükleniyor...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Henüz eşleşen elektronik ilan yok
          </h2>
          <p className="text-xs text-slate-600 max-w-lg mx-auto">
            Yukarıdaki <strong>Tek Tuşla Tara</strong> veya <strong>Sahibinden: İzmir + Didim (3 Gün)</strong> butonlarını kullanın (Opera Köprüsü v1.9 ile doğrulanmış Sahibinden ve Letgo adresleri taranır), ya da <strong>Toplu Aktar</strong> ile kopyaladığınız ilanları yapıştırın.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-3 whitespace-nowrap">Puan</th>
                  <th className="py-3 px-3 whitespace-nowrap">Ürün & Konum</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Fiyat / Emsal</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Kâr / Hızlı Satış</th>
                  <th className="py-3 px-3">Yorumumuz</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredItems.map((item) => {
                  const isDeal = item.dealCall === 'FIRSAT / HEMEN YAZ';
                  const isGood = item.dealCall === 'PAZARLIKLA ALINIR';
                  return (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedId(item.id)}
                      className="cursor-pointer hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                          {item.scoreTotal}
                          <span className="text-xs font-normal text-slate-400">/100</span>
                        </div>
                        <div
                          className={`text-[11px] font-semibold ${
                            isDeal ? 'text-emerald-700' : isGood ? 'text-amber-700' : 'text-slate-500'
                          }`}
                        >
                          {isDeal ? 'Fırsat' : isGood ? 'Pazarlıkla' : item.dealCall === 'PAHALI / GEÇ' ? 'Pahalı' : 'Piyasa'}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top max-w-[230px]">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                          <CategoryIcon cat={item.category} className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                          <span className="truncate">{item.brandModel}</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          {item.storageOrSpec} · {item.platform === 'letgo' ? 'Letgo' : item.platform === 'sahibinden' ? 'Sahibinden' : 'Manuel'} · {item.city}
                          {item.district && item.district !== 'Merkez' ? `/${item.district}` : ''} · {item.listingDateStr}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                          {item.isForeignDevice && (
                            <span className="font-semibold text-red-700">Yurt Dışı Uyarısı</span>
                          )}
                          {typeof item.batteryHealth === 'number' && (
                            <span className="text-slate-600">Pil %{item.batteryHealth}</span>
                          )}
                          {item.priceVerified ? (
                            <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3 h-3" /> Fiyat Doğrulandı
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={verifyingId === item.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleVerifyPrice(item.id);
                              }}
                              className="inline-flex items-center gap-0.5 font-semibold text-amber-700 hover:underline disabled:opacity-60"
                            >
                              <ShieldAlert className="w-3 h-3" />
                              {verifyingId === item.id ? 'Kontrol...' : 'Fiyatı Doğrula'}
                            </button>
                          )}
                          {item.rawDetailsFetched && (
                            <span className="inline-flex items-center gap-0.5 font-semibold text-slate-600">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Detay
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatTry(item.price)}
                        </div>
                        <div className={`text-xs font-mono tabular-nums ${item.marketDiffPercent >= 5 ? 'text-emerald-700' : item.marketDiffPercent < 0 ? 'text-red-700' : 'text-slate-500'}`}>
                          {item.marketDiffPercent >= 0 ? `-%${item.marketDiffPercent}` : `+%${Math.abs(item.marketDiffPercent)}`} ({formatTry(item.estimatedMarketValue)})
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                        <div className={`font-mono font-semibold tabular-nums ${item.estimatedProfit > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                          {item.estimatedProfit >= 0 ? '+' : ''}
                          {formatTry(item.estimatedProfit)}
                          <span className="text-[11px] font-normal ml-1">
                            (%{item.roiPercent})
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          Hızlı Satış {formatTry(item.quickSalePrice || item.estimatedMarketValue)}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top text-xs text-slate-600 max-w-[260px]">
                        <p className="line-clamp-2">{item.verdict}</p>
                        {item.personalNote && (
                          <p className="text-blue-700 mt-0.5 truncate">Not: {item.personalNote}</p>
                        )}
                      </td>
                      <td className="py-3 px-3 align-top text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedId(item.id)}
                            className="px-2 py-1 text-xs font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100"
                          >
                            Not / Detay
                          </button>
                          <a
                            href={resolveElectronicsListingUrl(item)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200"
                          >
                            İlana Git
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
            {filteredItems.map((item) => (
              <div key={item.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-sm text-slate-900">
                      <CategoryIcon cat={item.category} className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                      <span className="truncate">{item.brandModel}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {item.storageOrSpec} · {item.platform.toUpperCase()} · {item.city} · {item.listingDateStr}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                      {item.scoreTotal}/100
                    </div>
                    <div className={`text-[11px] font-semibold ${item.dealCall === 'FIRSAT / HEMEN YAZ' ? 'text-emerald-700' : 'text-slate-500'}`}>
                      {item.marketDiffPercent >= 0 ? `-%${item.marketDiffPercent}` : `+%${Math.abs(item.marketDiffPercent)}`}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <div className="text-slate-500">Fiyat</div>
                    <div className="font-mono font-semibold text-slate-900">{formatTry(item.price)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Emsal</div>
                    <div className="font-mono text-slate-700">{formatTry(item.estimatedMarketValue)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-slate-500">Tahmini Marj</div>
                    <div className={`font-mono font-semibold ${item.estimatedProfit > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                      {item.estimatedProfit >= 0 ? '+' : ''}
                      {formatTry(item.estimatedProfit)}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-slate-600">{item.verdict}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="text-[11px]">
                    {item.priceVerified ? (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3 h-3" /> Doğrulandı
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={verifyingId === item.id}
                        onClick={() => handleVerifyPrice(item.id)}
                        className="inline-flex items-center gap-0.5 font-semibold text-amber-700"
                      >
                        <ShieldAlert className="w-3 h-3" />
                        {verifyingId === item.id ? 'Kontrol...' : 'Fiyatı Doğrula'}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-md"
                    >
                      Not / Detay
                    </button>
                    <a
                      href={resolveElectronicsListingUrl(item)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md"
                    >
                      İlana Git
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick Search Links: Sahibinden 3 Gün + Letgo İzmir + Letgo Didim */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Doğrudan Tarama Bağlantıları (Sahibinden Son 3 Gün · Letgo İzmir &amp; Didim Ayrı)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Doğrulanmış 12 adres (6 Sahibinden: iPhone 11+, PS5, Laptop/Notebook · 6 Letgo: c15001, c15097, c15020). Opera Köprüsü v1.9 Letgo’da şehir çerezini otomatik ayarlar, Sahibinden 404 verirse kelime aramasına düşer.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {searchLinks.map((link) => (
            <a
              key={link.id}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="p-3.5 border border-slate-200 rounded-lg hover:border-blue-400 hover:bg-blue-50/40 transition-colors flex flex-col justify-between gap-2"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">{link.label}</span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">{link.description}</p>
              </div>
              <div className="text-[11px] font-medium text-blue-700">
                {link.cityLabel} · {link.freshness}
              </div>
            </a>
          ))}
        </div>
      </section>

      {/* Detail / Note Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" onClick={() => setSelectedId(null)}>
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-blue-700">
                  {CATEGORY_LABELS[selectedItem.category]} · {selectedItem.platform.toUpperCase()}
                </div>
                <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                  {selectedItem.brandModel} ({selectedItem.storageOrSpec})
                </h2>
                <div className="text-xs text-slate-500">
                  {selectedItem.city} / {selectedItem.district} · {selectedItem.listingDateStr}
                </div>
              </div>
              <button
                type="button"
                aria-label="Detay penceresini kapat"
                onClick={() => setSelectedId(null)}
                className="p-1 text-slate-400 hover:text-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 p-3 bg-slate-50 rounded-lg text-xs">
              <div>
                <div className="text-slate-500">İlan Fiyatı</div>
                <div className="font-mono font-bold text-slate-900 text-sm">{formatTry(selectedItem.price)}</div>
              </div>
              <div>
                <div className="text-slate-500">Piyasa Emsali</div>
                <div className="font-mono font-bold text-slate-800 text-sm">{formatTry(selectedItem.estimatedMarketValue)}</div>
              </div>
              <div>
                <div className="text-slate-500">Pazarlık Hedefi</div>
                <div className="font-mono font-bold text-emerald-700 text-sm">{formatTry(selectedItem.negotiationTargetPrice)}</div>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="font-bold text-slate-900">Sistem Yorumu ({selectedItem.scoreTotal}/100)</div>
              <p className="text-slate-700 leading-relaxed">{selectedItem.verdict}</p>
              {selectedItem.pros.length > 0 && (
                <ul className="list-disc list-inside text-emerald-800 space-y-0.5 pt-1">
                  {selectedItem.pros.map((p, i) => <li key={i}>{p}</li>)}
                </ul>
              )}
              {selectedItem.cons.length > 0 && (
                <ul className="list-disc list-inside text-red-700 space-y-0.5 pt-1">
                  {selectedItem.cons.map((c, i) => <li key={i}>{c}</li>)}
                </ul>
              )}
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={verifyingId === selectedItem.id}
                  onClick={() => handleVerifyPrice(selectedItem.id)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 disabled:opacity-60"
                >
                  {verifyingId === selectedItem.id ? 'Doğrulanıyor...' : 'Fiyatı Canlı Doğrula'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveDetail({ rawDetailsFetched: true })}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                    selectedItem.rawDetailsFetched
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {selectedItem.rawDetailsFetched ? '✓ İç Detay Denetlendi' : 'İç Detay Denetlendi İşaretle'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveDetail({ peersChecked: true })}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                    selectedItem.peersChecked
                      ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {selectedItem.peersChecked ? '✓ Emsal Kontrol Edildi' : 'Emsal Bakıldı İşaretle'}
                </button>
              </div>

              <div>
                <label htmlFor="elec-status" className="block text-xs font-semibold text-slate-700 mb-1">
                  Takip Durumu
                </label>
                <select
                  id="elec-status"
                  value={draftStatus}
                  onChange={(e) => setDraftStatus(e.target.value as ElectronicsWatchStatus)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="yeni">Yeni</option>
                  <option value="favori">Favori</option>
                  <option value="gorusuldu">Görüşüldü</option>
                  <option value="elendi">Elendi</option>
                </select>
              </div>

              <div>
                <label htmlFor="elec-note" className="block text-xs font-semibold text-slate-700 mb-1">
                  Kişisel Yorum / Not (Excel’e de eklenir)
                </label>
                <textarea
                  id="elec-note"
                  rows={3}
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  placeholder="Satıcıyla görüşme notu, çizik/pil bilgisi, teklif..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleDeleteItem(selectedItem.id)}
                className="px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 rounded-lg hover:bg-red-100"
              >
                Sil
              </button>
              <div className="flex items-center gap-2">
                <a
                  href={resolveElectronicsListingUrl(selectedItem)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                >
                  İlana Git
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  disabled={savingItem}
                  onClick={() => handleSaveDetail()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                >
                  {savingItem ? 'Kaydediliyor...' : 'Kaydet'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
