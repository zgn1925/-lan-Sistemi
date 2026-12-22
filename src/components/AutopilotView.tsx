import React, { useState } from 'react';
import {
  Activity,
  Download,
  KeyRound,
  Play,
  Power,
  RefreshCw,
  ShieldCheck,
  Copy,
  Check,
  ArrowRight,
  Globe,
  ExternalLink,
} from 'lucide-react';
import type {
  AnalyzedListing,
  AutopilotStatusResponse,
  RadarPreferences,
} from '../types/radar';
import { resolveListingUrl } from '../utils/scoring';
import { fetchApiJson, parseApiJson } from '../utils/safeFetchJson';

interface AutopilotViewProps {
  preferences: RadarPreferences;
  status: AutopilotStatusResponse | null;
  onRefreshStatus: () => Promise<void>;
  onSyncServerPool: () => Promise<number>;
  onSelectListing: (listing: AnalyzedListing) => void;
  onVisitListing?: (listing: AnalyzedListing) => void;
}

export function AutopilotView({
  preferences,
  status,
  onRefreshStatus,
  onSyncServerPool,
  onSelectListing,
  onVisitListing,
}: AutopilotViewProps) {
  const [savingConfig, setSavingConfig] = useState(false);
  const [runningNow, setRunningNow] = useState(false);
  const [syncingPool, setSyncingPool] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Bridge token kept strictly in React state memory (never stored in localStorage)
  const [bridgeToken, setBridgeToken] = useState('');
  const [claimingToken, setClaimingToken] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);

  const handleToggleDaemon = async (
    nextEnabled: boolean,
    nextInterval = status?.intervalMinutes ?? 15
  ) => {
    setSavingConfig(true);
    setErrorMsg(null);
    setActionNotice(null);
    try {
      await fetchApiJson('/api/autopilot/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: nextEnabled,
          intervalMinutes: nextInterval,
          preferences,
        }),
      }, 'Nöbetçi ayarı kaydedilemedi.');
      await onRefreshStatus();
      setActionNotice(
        nextEnabled
          ? `7/24 Otonom Nöbetçi aktif edildi (${nextInterval} dakikada bir otomatik tarar).`
          : '7/24 Otonom Nöbetçi duraklatıldı.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'İşlem başarısız.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRunNow = async () => {
    setRunningNow(true);
    setErrorMsg(null);
    setActionNotice(null);
    try {
      const data = await fetchApiJson<{ summary?: string }>(
        '/api/autopilot/run-now',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ preferences }),
        },
        'Tarama çalıştırılamadı.'
      );
      await onRefreshStatus();
      const added = await onSyncServerPool();
      setActionNotice(
        `${data.summary ?? 'Tarama tamamlandı.'} (${added} kayıt yerel radar havuzunuzla eşitlendi.)`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Tarama hatası.');
    } finally {
      setRunningNow(false);
    }
  };

  const handleSyncPoolClick = async () => {
    setSyncingPool(true);
    try {
      const count = await onSyncServerPool();
      setActionNotice(
        `Sunucuda yakalanan ${count} araçlık güncel havuz Radar tablonuza aktarıldı.`
      );
    } finally {
      setSyncingPool(false);
    }
  };

  const handleClaimBridgeToken = async () => {
    setClaimingToken(true);
    setErrorMsg(null);
    try {
      const data = await fetchApiJson<{ bridgeToken: string }>(
        '/api/bridge/claim',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        },
        'Köprü anahtarı oluşturulamadı.'
      );
      setBridgeToken(data.bridgeToken);
      await onRefreshStatus();
      setActionNotice(
        'Yeni Opera Köprüsü anahtarı oluşturuldu. Şimdi Opera eklentisini (.zip) indirebilirsiniz.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Anahtar oluşturma hatası.'
      );
    } finally {
      setClaimingToken(false);
    }
  };

  const handleDownloadExtension = async () => {
    if (!bridgeToken.trim()) {
      setErrorMsg(
        'Önce "Köprü Güvenlik Anahtarı Oluştur" butonuna tıklayın (veya ENV anahtarınızı girin).'
      );
      return;
    }
    setDownloadingZip(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/bridge/opera-extension.zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bridgeToken: bridgeToken.trim(), preferences }),
      });
      if (!res.ok) {
        await parseApiJson(res, 'Eklenti paketi oluşturulamadı.');
        throw new Error('Eklenti paketi oluşturulamadı.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'egeoto-opera-koprusu.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setActionNotice(
        'egeoto-opera-koprusu.zip indirildi. Klasöre çıkartıp opera://extensions sayfasından "Paketlenmemiş öğe yükle" ile kurabilirsiniz.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'İndirme hatası.');
    } finally {
      setDownloadingZip(false);
    }
  };

  const bookmarkletCode = bridgeToken.trim()
    ? `javascript:(()=>{fetch('${window.location.origin}/api/ingest/browser-push',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer ${bridgeToken.trim()}'},body:JSON.stringify({platform:'auto',pageUrl:location.href,rawBulkText:document.body.innerText.slice(0,45000)})}).then(r=>r.text()).then(t=>{try{const d=JSON.parse(t);alert('Özgünerdey Business: '+(d.importedCount||0)+' ilan aktarildi!');}catch{alert('Sunucudan gecici HTML yaniti alindi.');}}).catch(e=>alert('Hata: '+e.message));})();`
    : '';

  const handleCopyBookmarklet = async () => {
    if (!bookmarkletCode) return;
    await navigator.clipboard.writeText(bookmarkletCode);
    setCopiedBookmarklet(true);
    setTimeout(() => setCopiedBookmarklet(false), 2500);
  };

  const fmtDate = (iso: string | null) => {
    if (!iso) return 'Henüz çalışmadı';
    try {
      return new Date(iso).toLocaleString('tr-TR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 headline-balance">
            7/24 Otonom Nöbetçi & Opera Köprüsü
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Siz başında yokken sunucu arka planda düzenli tarama yapar; Opera eklentisi ise kendi tarayıcı oturumunuzla Sahibinden.com ve Arabam.com sekmelerini derinlemesine dolaşıp ilanları anlık olarak havuza akıtır.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSyncPoolClick}
          disabled={syncingPool}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors self-start sm:self-auto whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${syncingPool ? 'animate-spin' : ''}`}
          />
          {syncingPool
            ? 'Eşitleniyor...'
            : `Sunucu Havuzunu Radara Çek (${status?.poolCount ?? 0})`}
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800"
        >
          {errorMsg}
        </div>
      )}

      {actionNotice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-900">
          {actionNotice}
        </div>
      )}

      {/* Card 1: 7/24 Server Daemon */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900">
                7/24 Sunucu Otonom Nöbetçisi
              </h2>
              <span
                className={`text-xs font-semibold ${
                  status?.enabled ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                · {status?.enabled ? 'Aktif Çalışıyor' : 'Beklemede'}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              Tarayıcı kapalıyken bile Arabam.com ve Sahibinden web indekslerini belirlediğiniz aralıkla tarayıp 70.000 km üzeri, 2000+ model yüksek kârlı araçları beklemeye alır.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <label htmlFor="daemon-interval" className="sr-only">
              Tarama sıklığı
            </label>
            <select
              id="daemon-interval"
              value={status?.intervalMinutes ?? 15}
              disabled={savingConfig}
              onChange={(e) =>
                handleToggleDaemon(Boolean(status?.enabled), Number(e.target.value))
              }
              className="px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
            >
              <option value={5}>Her 5 dakikada bir</option>
              <option value={15}>Her 15 dakikada bir</option>
              <option value={30}>Her 30 dakikada bir</option>
              <option value={60}>Saatte bir</option>
            </select>

            <button
              type="button"
              disabled={savingConfig}
              onClick={() => handleToggleDaemon(!status?.enabled)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                status?.enabled
                  ? 'bg-red-50 text-red-700 hover:bg-red-100'
                  : 'bg-emerald-700 text-white hover:bg-emerald-800'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              {status?.enabled ? 'Nöbetçiyi Durdur' : '7/24 Nöbetçiyi Başlat'}
            </button>

            <button
              type="button"
              disabled={runningNow}
              onClick={handleRunNow}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              {runningNow ? 'Taranıyor...' : 'Şimdi 1 Tur Tara'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs">
          <div>
            <div className="text-slate-500">Son Tarama</div>
            <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
              {fmtDate(status?.lastRunIso ?? null)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Sonraki Otomatik Tur</div>
            <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
              {status?.enabled ? fmtDate(status?.nextRunIso ?? null) : 'Duraklatıldı'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Tamamlanan Tur / Havuz</div>
            <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
              {status?.totalCycles ?? 0} tur · {status?.poolCount ?? 0} araç
            </div>
          </div>
          <div>
            <div className="text-slate-500">Yüksek Kârlı Fırsat</div>
            <div className="font-mono font-semibold text-emerald-700 mt-0.5 tabular-nums">
              {status?.hotDealsCount ?? 0} araç yakalandı
            </div>
          </div>
        </div>

        {status?.lastSummary && (
          <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
            Son Durum: {status.lastSummary}
          </div>
        )}
      </section>

      {/* Card 2: Opera Browser Bridge */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-blue-700" />
            <h2 className="text-base font-bold text-slate-900">
              Opera Otonom Tarayıcı Köprüsü (Cloudflare Aşımı)
            </h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Sahibinden.com sunucu isteklerini Cloudflare ile engellediği için gerçek oturumunuzla gezen özel Opera eklentisini kurabilirsiniz. Letgo tamamen kaldırıldı; artık Opera eklentisi yalnızca Sahibinden.com ve Arabam.com sayfalarını daha derin tarayıp tüm yeni ilanları otomatik olarak bu panele gönderir.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <span>1. Adım: Kişisel Köprü Güvenlik Anahtarı</span>
            </div>

            <div className="flex gap-2">
              <input
                type="password"
                value={bridgeToken}
                onChange={(e) => setBridgeToken(e.target.value)}
                placeholder={
                  status?.bridgeTokenConfigured
                    ? 'Mevcut anahtarınızı yapıştırın veya yeni oluşturun'
                    : 'Henüz anahtar yok — Sağdaki butonla oluşturun'
                }
                aria-label="Köprü güvenlik anahtarı"
                className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                disabled={claimingToken}
                onClick={handleClaimBridgeToken}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {claimingToken ? 'Üretiliyor...' : 'Anahtar Oluştur'}
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Anahtar sunucuda hashlenerek saklanır; yalnızca sizin Opera tarayıcınızın veri göndermesine izin verir.
            </p>
          </div>

          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              2. Adım: Opera Eklentisini İndir veya Yer İmi Kopyala
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={downloadingZip || !bridgeToken.trim()}
                onClick={handleDownloadExtension}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                {downloadingZip
                  ? 'Paketleniyor...'
                  : 'Opera Eklentisini İndir (.zip)'}
              </button>

              <button
                type="button"
                disabled={!bookmarkletCode}
                onClick={handleCopyBookmarklet}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {copiedBookmarklet ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    Yer İmi Kopyalandı
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Hızlı Opera Yer İmi (Bookmarklet) Kopyala
                  </>
                )}
              </button>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              ZIP’i açıp Opera’da <span className="font-mono text-slate-800">opera://extensions</span> → Geliştirici Modu → Paketsiz Öğe Yükle (veya Yenile) adımıyla <strong className="text-slate-800">v1.9</strong>’u yükleyin. Otomobillerde Letgo kapalıdır (Sahibinden 60 sayfa + Arabam 40 sayfa). Elektronikte (iPhone 11+, PS5, Laptop/Bilgisayar) TV kaldırıldı; Sahibinden doğrulanmış <span className="font-mono text-slate-800">address_city=35/9</span> (Son 3 Gün + 404 yedek arama), Letgo ise <span className="font-mono text-slate-800">c15001 / c15097 / c15020</span> kategorilerinde otomatik İzmir/Didim konum çereziyle taranır.
            </p>
          </div>
        </div>
      </section>

      {/* Caught Hot Deals & Recent Autopilot Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">
            Yakalanan En İyi Galerici Fırsatları
          </h2>

          {!status || status.recentHotDeals.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              Henüz yüksek kârlı otonom yakalama yok. "Şimdi 1 Tur Tara" butonunu veya Opera Köprüsünü çalıştırarak ilk fırsatları çekebilirsiniz.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {status.recentHotDeals.slice(0, 8).map((car) => (
                <div
                  key={car.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {car.brandModel} ({car.year})
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">
                      {car.platform.toUpperCase()}
                      {car.listingNo ? ` · #${car.listingNo}` : ''} · {car.city} ·{' '}
                      <span className="font-mono text-emerald-700 font-semibold">
                        +{car.dealerAnalysis?.projectedNetProfit.toLocaleString('tr-TR') ?? '0'} TL kâr
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={resolveListingUrl(car)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onVisitListing?.(car)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200"
                    >
                      İlana Git
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => onSelectListing(car)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100"
                    >
                      {car.scoreTotal}/100
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">
            Son Nöbetçi & Tarayıcı Hareketleri
          </h2>

          {!status || status.recentLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              Henüz kayıtlı tarama döngüsü yok.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {status.recentLogs.slice(0, 8).map((log, i) => (
                <div key={`${log.atIso}-${i}`} className="py-2.5 first:pt-0 last:pb-0 space-y-0.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {log.source === 'opera-bridge'
                        ? 'Opera Köprüsü'
                        : log.source === 'daemon'
                          ? '7/24 Otonom Tur'
                          : 'Manuel Tetikleme'}
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {fmtDate(log.atIso)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{log.summary}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
