import 'dotenv/config';
import http from 'http';
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import * as cheerio from 'cheerio';
import { GoogleGenAI } from '@google/genai';
import {
  buildComparableSearchLinks,
  DEFAULT_PREFERENCES,
  detectPlatformFromInput,
  hasHeavyDamageSignal,
  hasSoldOrRemovedSignal,
  isExcludedNonTargetVehicle,
  isSyntheticOrTestListing,
  normalizeTurkish,
  parseListingHeuristic,
  scoreListing,
} from './src/utils/scoring.ts';
import {
  applyBenchmarksAndRescore,
  computeMarketBenchmarks,
  estimateBaselineMarketValue,
  extractListingNoFromUrlOrText,
  findNearestPeers,
  parseBulkSearchText,
} from './src/utils/marketBenchmark.ts';
import { evaluateDealerEconomics } from './src/utils/dealerEconomics.ts';
import { buildStoreZipBuffer } from './src/utils/zipBuilder.ts';
import { buildOperaExtensionEntries } from './src/utils/operaBridgeGenerator.ts';
import {
  applyElectronicsBenchmarksAndScore,
  buildElectronicsSearchLinks,
  isEligiblePs5,
  isRealisticElectronicsPrice,
  isSoldElectronicsText,
  parsePriceTry,
  parseRawElectronicsText,
} from './src/utils/electronics.ts';
import type {
  ElectronicsCategory,
  ElectronicsCity,
  ElectronicsListing,
  ElectronicsListingInput,
  ElectronicsPlatform,
  ElectronicsWatchStatus,
} from './src/types/electronics.ts';
import type {
  AnalyzedListing,
  AutopilotLogEntry,
  DiscoveredCandidate,
  ListingInput,
  PlatformId,
  RadarPreferences,
  SweepPlatformReport,
} from './src/types/radar.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY tanımlı değil. Lütfen Settings > Secrets panelinden API anahtarınızı kontrol edin.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function hasAiKey(): boolean {
  const apiKey = process.env.GEMINI_API_KEY;
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} zaman aşımına uğradı (${timeoutMs}ms)`));
    }, timeoutMs);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchHtmlWithTimeout(
  url: string,
  timeoutMs = 8500
): Promise<{ ok: boolean; status: number; html: string; error?: string }> {
  if (!isSafePublicHttpUrl(url)) {
    return { ok: false, status: 400, html: '', error: 'Geçersiz URL' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.7',
      },
    });
    const html = await response.text();
    const blocked =
      !response.ok ||
      html.toLowerCase().includes('just a moment') ||
      html.toLowerCase().includes('cf-browser-verification') ||
      html.toLowerCase().includes('olagan disi erisim');
    return { ok: response.ok && !blocked, status: response.status, html };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      html: '',
      error: err instanceof Error ? err.message : 'Bağlantı hatası',
    };
  } finally {
    clearTimeout(timer);
  }
}

interface ScrapedListingContext {
  platform: PlatformId;
  httpStatus: number;
  fetchedOk: boolean;
  extractedText: string;
  fetchNote: string;
}

async function fetchPlatformPageContext(url: string): Promise<ScrapedListingContext> {
  const platform = detectPlatformFromInput(url);
  const res = await fetchHtmlWithTimeout(url, 8500);
  if (!res.ok) {
    return {
      platform,
      httpStatus: res.status,
      fetchedOk: false,
      extractedText: res.html ? cheerio.load(res.html)('body').text().replace(/\s+/g, ' ').trim().slice(0, 1500) : '',
      fetchNote: `Sayfa HTTP ${res.status || 'bağlantı hatası'} döndürdü; Gemini URL Context ve Web Arama ile çözümleme deneniyor.`,
    };
  }

  const $ = cheerio.load(res.html);
  const parts: string[] = [];

  const pageTitle = $('title').text().trim();
  if (pageTitle) parts.push(`Başlık: ${pageTitle}`);

  const ogTitle = $('meta[property="og:title"]').attr('content')?.trim();
  if (ogTitle && ogTitle !== pageTitle) parts.push(`OG Başlık: ${ogTitle}`);

  const ogDesc =
    $('meta[property="og:description"]').attr('content')?.trim() ||
    $('meta[name="description"]').attr('content')?.trim();
  if (ogDesc) parts.push(`Açıklama: ${ogDesc}`);

  $('script[type="application/ld+json"]').each((_, el) => {
    const content = $(el).html()?.trim();
    if (content && content.length < 15000) {
      parts.push(`JSON-LD: ${content.slice(0, 4000)}`);
    }
  });

  const nextData = $('script#__NEXT_DATA__').html()?.trim();
  if (nextData) {
    parts.push(`NEXT_DATA: ${nextData.slice(0, 7000)}`);
  }

  $('script, style, noscript, svg, nav, footer').remove();
  const bodyText = $('body').text().replace(/\s+/g, ' ').trim();
  if (bodyText) {
    parts.push(`Sayfa Metni: ${bodyText.slice(0, 6000)}`);
  }

  const combined = parts.join('\n\n');
  const thin = combined.length < 120;

  return {
    platform,
    httpStatus: res.status,
    fetchedOk: !thin,
    extractedText: combined,
    fetchNote: thin
      ? 'Platform bot koruması nedeniyle ham HTML sınırlı; Gemini URL/Arama çözümlemesi kullanılıyor.'
      : 'Sayfa meta verileri, JSON-LD ve iç detaylar başarıyla okundu.',
  };
}

function extractUrlCitations(interaction: { steps?: Array<Record<string, unknown>> }) {
  const sources: Array<{ url: string; title: string }> = [];
  const seen = new Set<string>();
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content as Array<Record<string, unknown>>) {
        if (block.type === 'text' && Array.isArray(block.annotations)) {
          for (const ann of block.annotations as Array<Record<string, unknown>>) {
            if (ann.type === 'url_citation' && typeof ann.url === 'string' && !seen.has(ann.url)) {
              seen.add(ann.url);
              sources.push({
                url: ann.url,
                title: typeof ann.title === 'string' ? ann.title : ann.url,
              });
            }
          }
        }
      }
    }
  }
  return sources;
}

/**
 * Recursively walks JSON objects (like __NEXT_DATA__ from Arabam.com)
 * to extract structured vehicle listing arrays without brittle key paths.
 */
function walkJsonForListings(
  node: unknown,
  platform: PlatformId,
  defaultCity: string,
  out: DiscoveredCandidate[],
  seenUrls: Set<string>
) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) {
      walkJsonForListings(item, platform, defaultCity, out, seenUrls);
    }
    return;
  }

  const obj = node as Record<string, unknown>;
  const titleVal = obj.title ?? obj.modelName ?? obj.subject ?? obj.name;
  const priceVal =
    typeof obj.price === 'number'
      ? obj.price
      : typeof (obj.price as Record<string, unknown>)?.value === 'number'
        ? ((obj.price as Record<string, unknown>).value as number)
        : typeof obj.priceFormatted === 'string'
          ? parseInt(obj.priceFormatted.replace(/[^\d]/g, ''), 10)
          : null;

  const idVal = obj.id ?? obj.advertId ?? obj.listingId;
  const urlVal = typeof obj.url === 'string' ? obj.url : typeof obj.link === 'string' ? obj.link : '';

  if (
    typeof titleVal === 'string' &&
    titleVal.length >= 6 &&
    typeof priceVal === 'number' &&
    priceVal >= 100000 &&
    priceVal <= 5000000
  ) {
    let fullUrl = urlVal;
    if (fullUrl && fullUrl.startsWith('/')) {
      fullUrl =
        platform === 'arabam'
          ? `https://www.arabam.com${fullUrl}`
          : `https://www.sahibinden.com${fullUrl}`;
    } else if (!fullUrl && idVal && platform === 'arabam') {
      fullUrl = `https://www.arabam.com/ilan/${idVal}`;
    }

    const dedupe = fullUrl || `${platform}:${idVal || titleVal}:${priceVal}`;
    if (!seenUrls.has(dedupe)) {
      seenUrls.add(dedupe);
      const kmRaw = obj.km ?? obj.kilometers ?? obj.mileage;
      const parsedKm =
        typeof kmRaw === 'number'
          ? kmRaw
          : typeof kmRaw === 'string'
            ? parseInt(kmRaw.replace(/[^\d]/g, ''), 10) || null
            : null;
      const kmHint =
        parsedKm !== null && parsedKm >= 1970 && parsedKm <= 2027 ? null : parsedKm;
      const yearRaw = obj.year ?? obj.modelYear;
      const yearHint =
        typeof yearRaw === 'number'
          ? yearRaw
          : typeof yearRaw === 'string'
            ? parseInt(yearRaw, 10) || null
            : null;
      const cityVal =
        typeof obj.cityName === 'string'
          ? obj.cityName
          : typeof obj.city === 'string'
            ? obj.city
            : defaultCity;
      const districtVal =
        typeof obj.townName === 'string'
          ? obj.townName
          : typeof obj.district === 'string'
            ? obj.district
            : '';

      const listingNo =
        (idVal ? String(idVal) : undefined) ||
        extractListingNoFromUrlOrText(fullUrl || titleVal);

      out.push({
        id: `${platform}-${listingNo || out.length}-${Date.now()}`,
        platform,
        listingNo,
        title: titleVal.slice(0, 180),
        url: fullUrl,
        snippet: `${cityVal}${districtVal ? ` / ${districtVal}` : ''} · ${
          yearHint ? `${yearHint} Model` : ''
        } ${kmHint ? `· ${kmHint.toLocaleString('tr-TR')} km` : ''}`.trim(),
        city: cityVal,
        district: districtVal,
        priceHint: priceVal,
        yearHint,
        kmHint,
        heavyDamageRisk: hasHeavyDamageSignal(
          `${titleVal} ${String(obj.description ?? '')}`
        ),
        publishedHint:
          typeof obj.dateFormatted === 'string'
            ? obj.dateFormatted
            : typeof obj.startedAt === 'string'
              ? obj.startedAt.slice(0, 10)
              : 'Son 3 gün',
      });
    }
  }

  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      walkJsonForListings(val, platform, defaultCity, out, seenUrls);
    }
  }
}

async function crawlArabamLive(
  prefs: RadarPreferences,
  maxPagesPerCity = 2
): Promise<{ candidates: DiscoveredCandidate[]; report: SweepPlatformReport }> {
  const candidates: DiscoveredCandidate[] = [];
  const seen = new Set<string>();
  let okPages = 0;
  let totalTried = 0;

  const citySlugMap: Record<string, string> = {
    izmir: 'izmir',
    manisa: 'manisa',
    aydin: 'aydin',
    denizli: 'denizli',
    balikesir: 'balikesir',
  };

  // Arabam: user specifically requested city selection + Son 24 Saat (days=1)
  const days = '1';
  const tasks: Array<{ city: string; url: string }> = [];

  for (const city of prefs.targetCities) {
    const slug = citySlugMap[normalizeTurkish(city)];
    if (!slug) continue;

    for (let page = 1; page <= maxPagesPerCity; page++) {
      totalTried++;
      const url = `https://www.arabam.com/ikinci-el/otomobil/${slug}?minPrice=${Math.round(
        prefs.minPrice
      )}&maxPrice=${Math.round(prefs.maxPrice)}&days=${days}&take=50&page=${page}&sort=startedAt.desc`;
      tasks.push({ city, url });
    }
  }

  const fetchedPages = await Promise.all(
    tasks.map(async (t) => ({
      city: t.city,
      res: await fetchHtmlWithTimeout(t.url, 4500),
    }))
  );

  for (const { city, res } of fetchedPages) {
    if (!res.ok) continue;
    okPages++;

    const $ = cheerio.load(res.html);

    // 1) Try Next.js __NEXT_DATA__
    const nextDataRaw = $('script#__NEXT_DATA__').html()?.trim();
    if (nextDataRaw) {
      try {
        const nextJson = JSON.parse(nextDataRaw);
        walkJsonForListings(nextJson, 'arabam', city, candidates, seen);
      } catch {
        // Ignore malformed JSON
      }
    }

    // 2) Fallback HTML table/card scraping on Arabam.com (walks ancestors if <a> sits inside inner div)
    $('tr.listing-list-item, div.listing-card, a[href*="/ilan/"]').each((_, el) => {
      let node = $(el);
      const linkEl = node.is('a') ? node : node.find('a[href*="/ilan/"]').first();
      const href = linkEl.attr('href');
      if (!href || !href.includes('/ilan/')) return;
      const fullUrl = href.startsWith('http')
        ? href.split('?')[0]
        : `https://www.arabam.com${href.split('?')[0]}`;
      if (seen.has(fullUrl)) return;

      if (node.is('a')) {
        let p = node.parent();
        for (let step = 0; step < 6 && p.length > 0; step++) {
          const pText = p.text().replace(/\s+/g, ' ').trim();
          if (pText.length <= 1600 && /(\d{1,3}(?:\.\d{3})+|\d{6,8})\s*TL/i.test(pText)) {
            node = p;
            break;
          }
          p = p.parent();
        }
      }

      const rowText = node.text().replace(/\s+/g, ' ').trim();
      if (hasSoldOrRemovedSignal(rowText)) return;
      const priceMatch = rowText.match(/(\d{1,3}(?:\.\d{3})+|\d{6,8})\s*TL/i);
      if (!priceMatch) return;
      const price = parseInt(priceMatch[1].replace(/\./g, ''), 10);
      if (price < prefs.minPrice || price > prefs.maxPrice) return;

      const yearMatch = rowText.match(/\b(19[7-9]\d|20[0-2]\d)\b/);
      const kmMatch = rowText.match(/(\d{1,3}(?:\.\d{3})+|\d{5,6})\s*km/i);
      const rawKm = kmMatch ? parseInt(kmMatch[1].replace(/\./g, ''), 10) : null;
      const safeKm = rawKm !== null && rawKm >= 1970 && rawKm <= 2027 ? null : rawKm;
      const listingNo = extractListingNoFromUrlOrText(fullUrl);

      if (
        isExcludedNonTargetVehicle({
          platform: 'arabam',
          title: linkEl.text().trim() || rowText,
          brandModel: linkEl.text().trim() || rowText,
          year: yearMatch ? parseInt(yearMatch[1], 10) : undefined,
          price,
          mileageKm: safeKm ?? undefined,
        })
      ) {
        return;
      }

      seen.add(fullUrl);
      candidates.push({
        id: `arabam-${listingNo || candidates.length}-${Date.now()}`,
        platform: 'arabam',
        listingNo,
        title: linkEl.text().trim().slice(0, 140) || rowText.slice(0, 120),
        url: fullUrl,
        snippet: rowText.slice(0, 220),
        city,
        priceHint: price,
        yearHint: yearMatch ? parseInt(yearMatch[1], 10) : null,
        kmHint: safeKm,
        heavyDamageRisk: hasHeavyDamageSignal(rowText),
        publishedHint: 'Son 24 saat',
      });
    });
  }

  return {
    candidates,
    report: {
      platform: 'arabam',
      label: 'Arabam.com',
      status: candidates.length > 0 ? 'ok' : okPages > 0 ? 'partial' : 'blocked',
      fetchedCount: candidates.length,
      message:
        candidates.length > 0
          ? `${okPages} sayfa tarandı, ${candidates.length} ilan ve ilan numarası çekildi.`
          : okPages > 0
            ? 'Sayfalar açıldı ancak liste kartları JS ile yükleniyor; Google Search taraması destekledi.'
            : 'Arabam.com doğrudan sunucu isteğini sınırladı; Google Search ve Toplu Yapıştırma aktif.',
    },
  };
}

const LISTING_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    platform: {
      type: 'string',
      enum: ['sahibinden', 'arabam', 'manuel'],
      description: 'İlanın geldiği platform.',
    },
    listingNo: { type: 'string', description: 'Varsa ilan numarası (ör. 1219482710).' },
    title: { type: 'string', description: 'İlan başlığı (kısa ve net Türkçe).' },
    brandModel: { type: 'string', description: 'Marka, model ve motor/paket bilgisi.' },
    year: { type: 'integer', description: 'Model yılı (ör. 2015).' },
    price: { type: 'number', description: 'İlan satış fiyatı (TL olarak tam sayı).' },
    estimatedMarketValue: {
      type: 'number',
      description: 'Türkiye ikinci el piyasasında bu araç için tahmini gerçekçi piyasa değeri (TL).',
    },
    estimatedExpense: {
      type: 'number',
      description: 'İlandaki bakım, lastik, muayene, kaporta veya mekanik eksikler için tahmini acil masraf tutarı (TL).',
    },
    mileageKm: { type: 'integer', description: 'Aracın kilometresi.' },
    fuelType: { type: 'string', description: 'Yakıt tipi.' },
    transmission: { type: 'string', description: 'Vites tipi.' },
    city: { type: 'string', description: 'İl adı.' },
    district: { type: 'string', description: 'İlçe adı.' },
    listingDateStr: { type: 'string', description: 'İlan tarihi.' },
    daysAgo: { type: 'integer', description: 'Kaç gün önce girildiği.' },
    heavyDamage: { type: 'boolean', description: 'Ağır hasar / pert varsa true.' },
    tramerAmount: { type: 'number', description: 'Tramer toplamı (TL).' },
    paintedPartsCount: { type: 'integer', description: 'Boyalı parça sayısı.' },
    replacedPartsCount: { type: 'integer', description: 'Değişen parça sayısı.' },
    damageSummary: { type: 'string', description: 'Hasar ve ekspertiz özeti.' },
    expenseSummary: { type: 'string', description: 'Yapılacak masraf özeti.' },
    verdict: { type: 'string', description: 'Uzman F/P yorumu.' },
    pros: { type: 'array', items: { type: 'string' } },
    cons: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'platform',
    'title',
    'brandModel',
    'year',
    'price',
    'estimatedMarketValue',
    'estimatedExpense',
    'mileageKm',
    'fuelType',
    'transmission',
    'city',
    'district',
    'listingDateStr',
    'daysAgo',
    'heavyDamage',
    'tramerAmount',
    'paintedPartsCount',
    'replacedPartsCount',
    'damageSummary',
    'expenseSummary',
    'verdict',
    'pros',
    'cons',
  ],
};

const DISCOVERY_SCHEMA = {
  type: 'object',
  properties: {
    candidates: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          platform: { type: 'string', enum: ['sahibinden', 'arabam'] },
          listingNo: { type: 'string' },
          title: { type: 'string' },
          url: { type: 'string' },
          snippet: { type: 'string' },
          city: { type: 'string' },
          priceHint: { type: 'number' },
          yearHint: { type: 'integer' },
          kmHint: { type: 'integer' },
          heavyDamageRisk: { type: 'boolean' },
          publishedHint: { type: 'string' },
        },
        required: [
          'platform',
          'title',
          'url',
          'snippet',
          'city',
          'heavyDamageRisk',
          'publishedHint',
        ],
      },
    },
    marketAdvice: { type: 'string' },
  },
  required: ['candidates', 'marketAdvice'],
};

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '5mb' }));

// Confined server-side data store for 7/24 autopilot daemon & Opera bridge
const DATA_DIR = path.resolve(__dirname, '.radar-data');
function resolveSafeDataFile(filename: string): string {
  const safeName = path.basename(filename);
  const resolved = path.resolve(DATA_DIR, safeName);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Geçersiz veri dosya yolu');
  }
  return resolved;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

interface PersistedAutopilotState {
  enabled: boolean;
  intervalMinutes: number;
  lastRunIso: string | null;
  nextRunIso: string | null;
  totalCycles: number;
  lastSummary: string;
  preferences: RadarPreferences;
  recentLogs: AutopilotLogEntry[];
}

interface BridgeConfig {
  salt: string;
  tokenHash: string;
  createdAtIso: string;
}

let autopilotState: PersistedAutopilotState = {
  enabled: false,
  intervalMinutes: 15,
  lastRunIso: null,
  nextRunIso: null,
  totalCycles: 0,
  lastSummary: 'Otonom nöbetçi henüz başlatılmadı.',
  preferences: DEFAULT_PREFERENCES,
  recentLogs: [],
};

let serverPool: AnalyzedListing[] = [];
let bridgeConfig: BridgeConfig | null = null;
let autopilotTimer: ReturnType<typeof setInterval> | null = null;
let cycleRunning = false;

function loadServerPersistence() {
  try {
    ensureDataDir();
    const stateFile = resolveSafeDataFile('autopilot-state.json');
    if (fs.existsSync(stateFile)) {
      const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      autopilotState = { ...autopilotState, ...parsed };
    }
    const poolFile = resolveSafeDataFile('autopilot-pool.json');
    if (fs.existsSync(poolFile)) {
      const parsedPool = JSON.parse(fs.readFileSync(poolFile, 'utf8'));
      if (Array.isArray(parsedPool)) {
        const cleanPool = parsedPool.filter(
          (item) =>
            !isSyntheticOrTestListing(item) &&
            !isExcludedNonTargetVehicle(item) &&
            !hasSoldOrRemovedSignal(`${item.title || ''} ${item.verdict || ''} ${item.damageSummary || ''}`)
        );
        serverPool = applyBenchmarksAndRescore(cleanPool, autopilotState.preferences);
        if (cleanPool.length !== parsedPool.length) {
          saveServerPool();
        }
      }
    }
    const bridgeFile = resolveSafeDataFile('bridge-config.json');
    if (fs.existsSync(bridgeFile)) {
      bridgeConfig = JSON.parse(fs.readFileSync(bridgeFile, 'utf8')) as BridgeConfig;
    }
  } catch {
    // Start fresh if persistence files are unreadable
  }
}

function saveAutopilotState() {
  try {
    ensureDataDir();
    fs.writeFileSync(
      resolveSafeDataFile('autopilot-state.json'),
      JSON.stringify(autopilotState, null, 2),
      'utf8'
    );
  } catch {
    // Non-fatal
  }
}

function saveServerPool() {
  try {
    ensureDataDir();
    fs.writeFileSync(
      resolveSafeDataFile('autopilot-pool.json'),
      JSON.stringify(serverPool.slice(0, 3000)),
      'utf8'
    );
  } catch {
    // Non-fatal
  }
}

function saveBridgeConfig(cfg: BridgeConfig) {
  ensureDataDir();
  fs.writeFileSync(
    resolveSafeDataFile('bridge-config.json'),
    JSON.stringify(cfg, null, 2),
    'utf8'
  );
  bridgeConfig = cfg;
}

function hashToken(token: string, salt: string): string {
  return crypto.scryptSync(token, salt, 64).toString('hex');
}

function getEnvBridgeToken(): string {
  const raw = process.env.INGEST_BRIDGE_TOKEN?.trim() || '';
  if (!raw || raw === 'MY_INGEST_BRIDGE_TOKEN') return '';
  return raw;
}

function verifyBridgeToken(candidateToken: string): boolean {
  if (!candidateToken || typeof candidateToken !== 'string') return false;
  const envToken = getEnvBridgeToken();
  if (envToken) {
    const a = Buffer.from(candidateToken);
    const b = Buffer.from(envToken);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  if (!bridgeConfig) return false;
  const candidateHash = hashToken(candidateToken, bridgeConfig.salt);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(bridgeConfig.tokenHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function isBridgeTokenConfigured(): boolean {
  return Boolean(getEnvBridgeToken() || bridgeConfig);
}

function removeFromServerPool(target: {
  listingId?: string;
  listingNo?: string;
  pageUrl?: string;
}): { removedCount: number; removedIds: string[] } {
  const cleanUrl = (target.pageUrl || '').split('?')[0];
  const no = (target.listingNo || '').trim() || (cleanUrl ? extractListingNoFromUrlOrText(cleanUrl) : '') || '';
  const removedIds: string[] = [];

  const nextPool = serverPool.filter((item) => {
    const matchId = Boolean(target.listingId && item.id === target.listingId);
    const matchNo = Boolean(no && item.listingNo === no);
    const itemUrl = (item.sourceUrl || '').split('?')[0];
    const matchUrl = Boolean(cleanUrl && itemUrl && itemUrl === cleanUrl);
    if (matchId || matchNo || matchUrl) {
      removedIds.push(item.id);
      return false;
    }
    return true;
  });

  if (removedIds.length > 0) {
    serverPool = nextPool;
    saveServerPool();
  }
  return { removedCount: removedIds.length, removedIds };
}

function mergeIntoServerPool(
  incoming: AnalyzedListing[],
  prefs: RadarPreferences
): { addedCount: number; hotDealsCount: number } {
  const byKey = new Map<string, AnalyzedListing>();
  const keyOf = (item: AnalyzedListing) =>
    item.listingNo
      ? `${item.platform}:no:${item.listingNo}`
      : item.sourceUrl
        ? `url:${item.sourceUrl}`
        : `id:${item.id}`;

  for (const existing of serverPool) {
    if (
      isExcludedNonTargetVehicle(existing) ||
      hasSoldOrRemovedSignal(
        `${existing.title || ''} ${existing.verdict || ''} ${existing.damageSummary || ''}`
      )
    ) {
      continue;
    }
    byKey.set(keyOf(existing), existing);
  }

  let addedCount = 0;
  for (const item of incoming) {
    if (
      isExcludedNonTargetVehicle(item) ||
      hasSoldOrRemovedSignal(
        `${item.title || ''} ${item.verdict || ''} ${item.damageSummary || ''}`
      )
    ) {
      continue;
    }
    const k = keyOf(item);
    const prev = byKey.get(k);
    if (!prev) {
      byKey.set(k, item);
      addedCount++;
    } else {
      const nextRawDetails = Boolean(prev.rawDetailsFetched || item.rawDetailsFetched);
      const nextPeersChecked = Boolean(prev.peersChecked || item.peersChecked);
      const isGenericIncoming =
        item.brandModel.includes('Otomobil İlanı') ||
        item.title.includes('Otomobil İlanı');
      byKey.set(k, {
        ...prev,
        ...item,
        id: prev.id,
        title: isGenericIncoming && prev.title ? prev.title : item.title || prev.title,
        brandModel: isGenericIncoming && prev.brandModel ? prev.brandModel : item.brandModel || prev.brandModel,
        year: item.year === 2014 && prev.year !== 2014 ? prev.year : item.year,
        mileageKm: item.mileageKm === 160000 && prev.mileageKm !== 160000 ? prev.mileageKm : item.mileageKm,
        watchStatus:
          item.rawDetailsFetched && !item.heavyDamage && prev.watchStatus === 'elendi'
            ? 'yeni'
            : prev.watchStatus !== 'yeni'
              ? prev.watchStatus
              : item.watchStatus,
        personalNote: prev.personalNote || item.personalNote,
        rawDetailsFetched: nextRawDetails,
        peersChecked: nextPeersChecked,
        peersCheckedAtIso: item.peersCheckedAtIso || prev.peersCheckedAtIso,
      });
    }
  }

  serverPool = applyBenchmarksAndRescore(Array.from(byKey.values()), prefs).sort(
    (a, b) => b.scoreTotal - a.scoreTotal
  );
  saveServerPool();

  const hotDealsCount = serverPool.filter(
    (c) =>
      c.scoreBreakdown.eligible &&
      (c.dealerAnalysis?.dealerCall === 'KESİN AL / PAZARLIĞA OTUR' ||
        c.scoreTotal >= 84)
  ).length;

  return { addedCount, hotDealsCount };
}

loadServerPersistence();

// --- Electronics Radar Pool Persistence ---
const ELECTRONICS_POOL_FILE = path.join(__dirname, '.radar-data', 'electronics-pool.json');
let electronicsPool: ElectronicsListing[] = [];

function loadElectronicsPool(): void {
  try {
    if (fs.existsSync(ELECTRONICS_POOL_FILE)) {
      const raw = JSON.parse(fs.readFileSync(ELECTRONICS_POOL_FILE, 'utf8'));
      if (Array.isArray(raw)) {
        const cleaned = raw.filter(
          (x) =>
            x &&
            typeof x.id === 'string' &&
            typeof x.price === 'number' &&
            String(x.category) !== 'televizyon' &&
            x.eligible !== false &&
            !/zirve\s*ilanlar|tumunu\s*gor|tümünü\s*gör/i.test(String(x.title || '')) &&
            (x.category !== 'playstation' || isEligiblePs5(`${x.title || ''} ${x.brandModel || ''}`)) &&
            isRealisticElectronicsPrice(
              x.category,
              String(x.brandModel || ''),
              String(x.storageOrSpec || ''),
              x.price,
              Boolean(x.isForeignDevice)
            )
        );
        const metaMap = new Map<
          string,
          { id: string; watchStatus: ElectronicsWatchStatus; personalNote: string; createdAtIso: string }
        >();
        for (const prev of cleaned) {
          metaMap.set(prev.listingNo || prev.sourceUrl || prev.id, {
            id: prev.id,
            watchStatus: prev.watchStatus || 'yeni',
            personalNote: prev.personalNote || '',
            createdAtIso: prev.createdAtIso || new Date().toISOString(),
          });
        }
        electronicsPool = cleaned.length > 0
          ? applyElectronicsBenchmarksAndScore(cleaned, metaMap).sort(
              (a, b) => b.scoreTotal - a.scoreTotal || b.estimatedProfit - a.estimatedProfit
            )
          : [];
        if (cleaned.length !== raw.length) {
          saveElectronicsPool();
        }
      }
    }
  } catch {
    electronicsPool = [];
  }
}

function saveElectronicsPool(): void {
  try {
    const dir = path.dirname(ELECTRONICS_POOL_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      ELECTRONICS_POOL_FILE,
      JSON.stringify(electronicsPool.slice(0, 1500), null, 2),
      'utf8'
    );
  } catch {
    // Non-fatal
  }
}

function mergeIntoElectronicsPool(incoming: ElectronicsListingInput[]): {
  addedCount: number;
  updatedCount: number;
  mergedListings: ElectronicsListing[];
} {
  const existingMeta = new Map<
    string,
    { id: string; watchStatus: ElectronicsWatchStatus; personalNote: string; createdAtIso: string }
  >();
  const inputByKey = new Map<string, ElectronicsListingInput>();

  const makeKey = (item: ElectronicsListingInput) => {
    if (item.listingNo) return `${item.platform}:no:${item.listingNo}`;
    if (item.sourceUrl) return `url:${item.sourceUrl.split('?')[0]}`;
    return `${item.platform}:${item.category}:${item.brandModel}:${item.price}:${item.city}`;
  };

  for (const prev of electronicsPool) {
    const k = prev.listingNo || prev.sourceUrl || prev.id;
    existingMeta.set(k, {
      id: prev.id,
      watchStatus: prev.watchStatus,
      personalNote: prev.personalNote,
      createdAtIso: prev.createdAtIso,
    });
    inputByKey.set(makeKey(prev), prev);
  }

  let addedCount = 0;
  let updatedCount = 0;
  for (const item of incoming) {
    const key = makeKey(item);
    const prev = inputByKey.get(key);
    if (!prev) {
      inputByKey.set(key, item);
      addedCount++;
    } else {
      inputByKey.set(key, {
        ...prev,
        ...item,
        price: item.priceVerified ? item.price : (prev.priceVerified ? prev.price : item.price),
        priceVerified: Boolean(prev.priceVerified || item.priceVerified),
        rawDetailsFetched: Boolean(prev.rawDetailsFetched || item.rawDetailsFetched),
        peersChecked: Boolean(prev.peersChecked || item.peersChecked),
        batteryHealth: item.batteryHealth ?? prev.batteryHealth ?? null,
        hasBoxOrWarranty: Boolean(prev.hasBoxOrWarranty || item.hasBoxOrWarranty),
      });
      updatedCount++;
    }
  }

  const scored = applyElectronicsBenchmarksAndScore(
    Array.from(inputByKey.values()),
    existingMeta
  );
  scored.sort((a, b) => b.scoreTotal - a.scoreTotal || b.marketDiffPercent - a.marketDiffPercent);
  electronicsPool = scored.slice(0, 1500);
  saveElectronicsPool();
  return { addedCount, updatedCount, mergedListings: electronicsPool };
}

async function discoverElectronicsViaDuckDuckGo(
  query: string,
  categoryHint: ElectronicsCategory,
  platformHint: ElectronicsPlatform | 'auto',
  cityFallback?: ElectronicsCity
): Promise<ElectronicsListingInput[]> {
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await fetchHtmlWithTimeout(url, 8000);
    if (!res.ok || !res.html) return [];
    const $ = cheerio.load(res.html);
    const lines: string[] = [];
    $('.result').each((_i, el) => {
      if (lines.length >= 25) return;
      const a = $(el).find('a.result__a');
      const title = a.text().replace(/\s+/g, ' ').trim();
      let href = a.attr('href') || '';
      const uddg = href.match(/[?&]uddg=([^&]+)/);
      if (uddg) {
        try {
          href = decodeURIComponent(uddg[1]);
        } catch {}
      }
      const snippet = $(el).find('.result__snippet').text().replace(/\s+/g, ' ').trim();
      if (title && href) {
        lines.push(`${title} | ${snippet} | ${href}`);
      }
    });
    return parseRawElectronicsText(lines.join('\n'), {
      platformHint,
      categoryHint,
      cityFallback,
    });
  } catch {
    return [];
  }
}

loadElectronicsPool();

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'ozgunerdey-business',
    version: '1.9.0',
    poolCount: serverPool.length,
    electronicsPoolCount: electronicsPool.length,
  });
});

app.post('/api/analyze', async (req, res) => {
  try {
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const rawText = typeof req.body?.rawText === 'string' ? req.body.rawText.trim() : '';
    const preferences: RadarPreferences = req.body?.preferences ?? DEFAULT_PREFERENCES;

    if (!url && !rawText) {
      return res.status(400).json({
        error: 'Analiz için en az bir ilan linki (URL) veya ham ilan metni girmelisiniz.',
      });
    }

    const ai = getAiClient();

    let scrapedContext: ScrapedListingContext = {
      platform: detectPlatformFromInput(`${url} ${rawText}`),
      httpStatus: 0,
      fetchedOk: false,
      extractedText: '',
      fetchNote: '',
    };

    if (url) {
      scrapedContext = await fetchPlatformPageContext(url);
    }

    let urlResolvedText = '';
    let citationSources: Array<{ url: string; title: string }> = [];

    if (url && !scrapedContext.fetchedOk && rawText.length < 60) {
      try {
        const resolveInteraction = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: `Şu araç ilanını incele ve ilan numarası (ilan no) dahil tüm teknik/fiyat/hasar/konum detaylarını Türkçe özetle: ${url}.`,
          tools: [{ type: 'url_context' }, { type: 'google_search' }],
          store: false,
        });
        urlResolvedText = resolveInteraction.output_text ?? '';
        citationSources = extractUrlCitations(
          resolveInteraction as unknown as { steps?: Array<Record<string, unknown>> }
        );
      } catch {
        // Continue with available context
      }
    }

    const heuristic = parseListingHeuristic(`${rawText}\n${scrapedContext.extractedText}`, url);
    const extractedId = extractListingNoFromUrlOrText(
      `${url} ${rawText} ${scrapedContext.extractedText} ${urlResolvedText}`
    );

    const combinedContext = [
      url ? `İlan URL: ${url}` : '',
      extractedId ? `Tespit Edilen İlan No: ${extractedId}` : '',
      `Tespit Edilen Platform: ${scrapedContext.platform}`,
      scrapedContext.fetchNote ? `Bağlantı Notu: ${scrapedContext.fetchNote}` : '',
      rawText ? `Kullanıcının Yapıştırdığı İlan Metni:\n${rawText.slice(0, 7000)}` : '',
      scrapedContext.extractedText
        ? `Sayfadan Çıkarılan Ham Veri:\n${scrapedContext.extractedText.slice(0, 7000)}`
        : '',
      urlResolvedText ? `Web/URL Çözümleme Özeti:\n${urlResolvedText.slice(0, 4000)}` : '',
      `Ön Çıkarım İpuçları: ${JSON.stringify(heuristic)}`,
    ]
      .filter(Boolean)
      .join('\n\n---\n\n');

    const analysisInteraction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction:
        'Sen Türkiye ikinci el otomotiv piyasasında (Ege Bölgesi: İzmir, Manisa, Aydın, Denizli, Balıkesir) 20 yıllık deneyime sahip usta bir galerici, ekspertiz ve fiyat/performans analistisin. İlan numarasını, hasar/tramer durumunu, boya-değişen bilgisini, gizli bakım/lastik/mekanik masraflarını, 15-30 günde hızlı satılabilecek gerçekçi emsal piyasa değerini ve net al-sat kâr potansiyelini gerçekçi bir galerici gözüyle çıkarırsın.',
      input: `Aşağıdaki araç ilan verisini analiz et ve istenen JSON şemasına dönüştür.\n\nHedef kriterler: ${preferences.targetCities.join(', ')} · ${preferences.minPrice.toLocaleString('tr-TR')}–${preferences.maxPrice.toLocaleString('tr-TR')} TL · Son ${preferences.maxDaysOld} gün · Ağır hasarsız\n\nİlan Verisi:\n${combinedContext}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: LISTING_ANALYSIS_SCHEMA,
      },
      store: false,
    });

    const rawJson = analysisInteraction.output_text?.trim();
    if (!rawJson) {
      return res.status(502).json({
        error: 'İlan verisi ayrıştırılamadı. Lütfen ilan metnini kopyalayıp yapıştırarak tekrar deneyin.',
      });
    }

    const parsed = JSON.parse(rawJson) as ListingInput;
    const finalInput: ListingInput = {
      platform: parsed.platform || scrapedContext.platform || 'manuel',
      listingNo: parsed.listingNo || extractedId,
      sourceUrl: url || (citationSources[0]?.url ?? ''),
      title: parsed.title || heuristic.title || 'Araç İlanı',
      brandModel: parsed.brandModel || parsed.title || 'Bilinmeyen Model',
      year: Number(parsed.year) || heuristic.year || 2014,
      price: Number(parsed.price) || heuristic.price || 0,
      estimatedMarketValue:
        Number(parsed.estimatedMarketValue) || Number(parsed.price) || 0,
      estimatedExpense: Math.max(0, Number(parsed.estimatedExpense) || 0),
      mileageKm: Math.max(0, Number(parsed.mileageKm) || heuristic.mileageKm || 0),
      fuelType: parsed.fuelType || 'Belirtilmedi',
      transmission: parsed.transmission || 'Manuel',
      city: parsed.city || heuristic.city || 'İzmir',
      district: parsed.district || 'Merkez',
      listingDateStr: parsed.listingDateStr || 'Son 3 gün',
      daysAgo: Number.isFinite(Number(parsed.daysAgo)) ? Number(parsed.daysAgo) : 1,
      heavyDamage: Boolean(parsed.heavyDamage),
      tramerAmount: Math.max(0, Number(parsed.tramerAmount) || 0),
      paintedPartsCount: Math.max(0, Number(parsed.paintedPartsCount) || 0),
      replacedPartsCount: Math.max(0, Number(parsed.replacedPartsCount) || 0),
      damageSummary: parsed.damageSummary || 'Hasar detayı belirtilmedi.',
      expenseSummary: parsed.expenseSummary || 'Belirgin masraf bildirilmedi.',
      verdict: parsed.verdict || 'Analiz tamamlandı.',
      pros: Array.isArray(parsed.pros) ? parsed.pros.slice(0, 6) : [],
      cons: Array.isArray(parsed.cons) ? parsed.cons.slice(0, 6) : [],
      rawDetailsFetched: true,
    };

    const { distanceKm, breakdown } = scoreListing(finalInput, preferences);
    const dealerAnalysis = evaluateDealerEconomics(finalInput, preferences);
    const nowIso = new Date().toISOString();

    const result: AnalyzedListing = {
      ...finalInput,
      id: `anl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      distanceKm,
      scoreTotal: breakdown.total,
      scoreBreakdown: breakdown,
      dealerAnalysis,
      watchStatus: breakdown.disqualifiedReason ? 'elendi' : 'yeni',
      personalNote: finalInput.listingNo ? `İlan No: ${finalInput.listingNo}` : '',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };

    return res.json({
      listing: result,
      fetchNote: scrapedContext.fetchNote,
      citationSources,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'İlan analiz edilirken sunucu hatası oluştu.';
    const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
    return res.status(status).json({ error: message });
  }
});

/**
 * Single-click multi-platform live sweep:
 * Runs deeper Arabam.com multi-page crawler + multi-angle Gemini Google Search
 * across Sahibinden.com and Arabam.com, then computes peer benchmarks and 100-pt scores.
 */
app.post('/api/scout/sweep', async (req, res) => {
  try {
    const preferences: RadarPreferences = req.body?.preferences ?? DEFAULT_PREFERENCES;
    const brandHint =
      typeof req.body?.brandHint === 'string' ? req.body.brandHint.trim() : '';

    // 1. Run deeper HTML/JSON crawler for Arabam.com + check Sahibinden accessibility
    const [arabamRes, shProbe] = await Promise.all([
      crawlArabamLive(preferences, 6),
      fetchHtmlWithTimeout(
        `https://www.sahibinden.com/otomobil?address_city=35&price_min=${Math.round(
          preferences.minPrice
        )}&price_max=${Math.round(preferences.maxPrice)}&date=3days`,
        5500
      ),
    ]);

    const allCandidates: DiscoveredCandidate[] = [...arabamRes.candidates];
    const seenUrls = new Set(allCandidates.map((c) => c.url).filter(Boolean));
    const citations: Array<{ url: string; title: string }> = [];
    let marketAdvice = '';

    // 2. Run Gemini Google Search discovery focused exclusively on Sahibinden.com & Arabam.com
    let geminiSearchCountSh = 0;
    let geminiSearchError: string | null = null;

    if (hasAiKey()) {
      try {
        const ai = getAiClient();
        const priceMinK = Math.round(preferences.minPrice / 1000);
        const priceMaxK = Math.round(preferences.maxPrice / 1000);
        const citiesOr = preferences.targetCities.join(' OR ');
        const searchQueries = [
          `site:sahibinden.com/ilan ${citiesOr} otomobil ${
            brandHint || 'Clio OR Egea OR i20 OR Polo OR Corsa'
          } ${priceMinK} bin ${priceMaxK} bin TL ağır hasar yok`,
          `site:sahibinden.com/ilan ${citiesOr} otomobil ${
            brandHint || 'Megane OR Focus OR Astra OR Corolla OR Fiesta OR Sandero OR C-Elysee'
          } ${priceMinK} bin ${priceMaxK} bin TL ağır hasar yok`,
          `site:arabam.com/ilan ${citiesOr} otomobil ${
            brandHint || 'Clio OR Egea OR i20 OR Polo OR Corsa OR Focus OR Astra'
          } ${priceMinK} bin ${priceMaxK} bin TL`,
        ];

        const searchResponses = await withTimeout(
          Promise.all(
            searchQueries.map((q) =>
              ai.interactions.create({
                model: 'gemini-4-hydrogen',
                input: `Aşağıdaki sorguya uygun gerçek araç ilanlarını bul ve her biri için URL, başlık, ilan numarası (URL içinde geçiyorsa), fiyat, yıl, km, şehir ve özet çıkar. Kriter: ${preferences.targetCities.join(
                  ', '
                )}, ${preferences.minPrice.toLocaleString('tr-TR')}-${preferences.maxPrice.toLocaleString(
                  'tr-TR'
                )} TL, son ${preferences.maxDaysOld} gün, 70.000 km üzeri, 2000 model ve üzeri, üretimi durmuş eski/klasik araçlar hariç, elektrikli araçlar hariç, ağır hasarsız.\n\nSorgu: ${q}`,
                tools: [{ type: 'google_search' }],
                store: false,
              })
            )
          ),
          18000,
          'Çoklu platform arama'
        );

        const combinedText = searchResponses
          .map((r) => r.output_text ?? '')
          .filter(Boolean)
          .join('\n\n---\n\n');

        for (const r of searchResponses) {
          for (const c of extractUrlCitations(
            r as unknown as { steps?: Array<Record<string, unknown>> }
          )) {
            citations.push(c);
          }
        }

        if (combinedText) {
          const formatInteraction = await ai.interactions.create({
            model: 'gemini-4-hydrogen',
            input: `Aşağıdaki arama çıktılarından ve URL listesinden yapılandırılmış ilan listesi çıkar. Sahte URL üretme, sadece arama sonuçlarında geçen gerçek linkleri ve ilan numaralarını kullan.\n\nÇıktı:\n${combinedText.slice(
              0,
              14000
            )}\n\nKaynak URL Listesi:\n${JSON.stringify(citations.slice(0, 40))}`,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: DISCOVERY_SCHEMA,
            },
            store: false,
          });

          const parsed = JSON.parse(formatInteraction.output_text?.trim() || '{}') as {
            candidates?: Array<Omit<DiscoveredCandidate, 'id'>>;
            marketAdvice?: string;
          };
          marketAdvice = parsed.marketAdvice || '';

          for (const item of parsed.candidates ?? []) {
            if (item.url && seenUrls.has(item.url)) continue;
            if (item.url) seenUrls.add(item.url);
            const detected = detectPlatformFromInput(item.url || item.title);
            if (detected === 'letgo') continue;
            const plat: 'sahibinden' | 'arabam' =
              item.platform === 'sahibinden' || item.platform === 'arabam'
                ? item.platform
                : detected === 'arabam'
                  ? 'arabam'
                  : 'sahibinden';
            if (plat === 'sahibinden') geminiSearchCountSh++;

            allCandidates.push({
              id: `gsearch-${plat}-${allCandidates.length}-${Date.now()}`,
              platform: plat,
              listingNo:
                item.listingNo || extractListingNoFromUrlOrText(`${item.url} ${item.title}`),
              title: item.title,
              url: item.url,
              snippet: item.snippet,
              city: item.city || preferences.baseCity,
              priceHint: typeof item.priceHint === 'number' ? item.priceHint : null,
              yearHint: typeof item.yearHint === 'number' ? item.yearHint : null,
              kmHint: typeof item.kmHint === 'number' ? item.kmHint : null,
              heavyDamageRisk: Boolean(item.heavyDamageRisk),
              publishedHint: item.publishedHint || `Son ${preferences.maxDaysOld} gün`,
            });
          }
        }
      } catch (err) {
        geminiSearchError = err instanceof Error ? err.message : 'Google Search hatası';
      }
    }

    // 3. Convert crawled candidates into scored AnalyzedListings + learn peer benchmarks
    const nowIso = new Date().toISOString();
    const rawListings: AnalyzedListing[] = allCandidates
      .filter((c) => c.platform !== 'letgo')
      .filter((c) => !c.priceHint || (c.priceHint >= 100000 && c.priceHint <= 5000000))
      .map((c, idx) => {
        const year = c.yearHint || 2015;
        const km = c.kmHint && (c.kmHint < 1970 || c.kmHint > 2027) ? c.kmHint : 155000;
        const price = c.priceHint || 440000;
        const estMarket = estimateBaselineMarketValue(c.title, year, km);
        const input: ListingInput = {
          platform: c.platform,
          listingNo: c.listingNo,
          sourceUrl: c.url,
          title: c.title,
          brandModel: c.title.slice(0, 80),
          year,
          price,
          estimatedMarketValue: estMarket,
          estimatedExpense: 8000,
          mileageKm: km,
          fuelType: c.fuelHint || 'Dizel / Benzin',
          transmission: c.transmissionHint || 'Manuel',
          city: c.city || preferences.baseCity,
          district: c.district || 'Merkez',
          listingDateStr: c.publishedHint || `Son ${preferences.maxDaysOld} gün`,
          daysAgo: c.daysAgoHint ?? 1,
          heavyDamage: c.heavyDamageRisk,
          tramerAmount: 0,
          paintedPartsCount: 0,
          replacedPartsCount: 0,
          damageSummary: c.heavyDamageRisk
            ? 'Başlık/özet içinde ağır hasar sinyali görüldü.'
            : 'Tarama özeti — tam iç ekspertiz için "İç Detayları Çek" butonunu kullanabilirsiniz.',
          expenseSummary: 'Standart bakım payı (~8.000 TL) öngörüldü.',
          verdict: c.snippet || 'Canlı taramadan eklendi.',
          pros: [],
          cons: [],
          rawDetailsFetched: false,
        };
        const { distanceKm, breakdown } = scoreListing(input, preferences);
        return {
          ...input,
          id: `sweep-${c.platform}-${c.listingNo || idx}-${Date.now()}`,
          distanceKm,
          scoreTotal: breakdown.total,
          scoreBreakdown: breakdown,
          watchStatus: (breakdown.disqualifiedReason ? 'elendi' : 'yeni') as AnalyzedListing['watchStatus'],
          personalNote: c.listingNo ? `İlan No: ${c.listingNo}` : '',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
      })
      .filter((item) => !isExcludedNonTargetVehicle(item));

    const scoredListings = applyBenchmarksAndRescore(rawListings, preferences);

    const sahibindenReport: SweepPlatformReport = {
      platform: 'sahibinden',
      label: 'Sahibinden.com',
      status: shProbe.ok
        ? 'ok'
        : geminiSearchCountSh > 0
          ? 'partial'
          : 'blocked',
      fetchedCount: scoredListings.filter((l) => l.platform === 'sahibinden').length,
      message: shProbe.ok
        ? 'Sahibinden bağlantısı açık.'
        : geminiSearchCountSh > 0
          ? `Doğrudan bot koruması (Cloudflare) nedeniyle Google Search indeksi üzerinden ${geminiSearchCountSh} ilan çekildi. 1000+ ilan için "Toplu Sayfa Yapıştır" ile tarayıcınızdan kopyala-yapıştır yapabilirsiniz.`
          : `Sahibinden Cloudflare koruması sunucu isteğini engelledi (${geminiSearchError || '403'}). Tarayıcınızda hazır linki açıp Ctrl+A -> Ctrl+C ile "Toplu Sayfa Yapıştır" alanına yüzlerce ilanı tek seferde aktarabilirsiniz.`,
    };

    const platformReports: SweepPlatformReport[] = [
      arabamRes.report,
      sahibindenReport,
    ];

    return res.json({
      candidates: allCandidates.filter((c) => c.platform !== 'letgo'),
      listings: scoredListings,
      platformReports,
      citations,
      marketAdvice,
    });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Çoklu platform taraması başarısız oldu.',
    });
  }
});

/**
 * Bulk search-results parser: parses 50-1000+ copy-pasted listings from Sahibinden
 * or Arabam.com in one call, extracts listing numbers, learns peer medians,
 * and ranks all cars out of 100.
 */
app.post('/api/scout/bulk-import', async (req, res) => {
  try {
    const rawBulkText =
      typeof req.body?.rawBulkText === 'string' ? req.body.rawBulkText : '';
    const platformHint = (req.body?.platformHint || 'auto') as PlatformId | 'auto';
    const preferences: RadarPreferences = req.body?.preferences ?? DEFAULT_PREFERENCES;

    if (!rawBulkText.trim()) {
      return res.status(400).json({
        error: 'Lütfen arama sonuçları sayfasından kopyaladığınız metni yapıştırın.',
      });
    }

    const parsed = parseBulkSearchText(rawBulkText, platformHint, preferences);
    if (parsed.length === 0) {
      return res.status(422).json({
        error:
          'Metin içinde geçerli araç fiyatı (örn. 435.000 TL) ve ilan satırı bulunamadı. Arama sonuçları sayfasını kopyaladığınızdan emin olun.',
      });
    }

    const peerGroups = computeMarketBenchmarks(parsed).size;

    return res.json({
      listings: parsed,
      importedCount: parsed.length,
      peerGroupsLearned: peerGroups,
    });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Toplu aktarım sırasında hata oluştu.',
    });
  }
});

/**
 * Fetches full internal details (description, tramer, painted/replaced parts, listingNo)
 * for a single listing URL and re-scores it out of 100.
 */
app.post('/api/scout/listing-detail', async (req, res) => {
  try {
    const listing = req.body?.listing as AnalyzedListing | undefined;
    const preferences: RadarPreferences = req.body?.preferences ?? DEFAULT_PREFERENCES;

    if (!listing || !listing.sourceUrl) {
      return res.status(400).json({
        error: 'İç detay çekmek için ilanın kaynak URL adresi gereklidir.',
      });
    }

    const scraped = await fetchPlatformPageContext(listing.sourceUrl);

    // 1) Automatic sold / removed listing check on HTTP 404/410 or page text
    if (
      scraped.httpStatus === 404 ||
      scraped.httpStatus === 410 ||
      hasSoldOrRemovedSignal(scraped.extractedText)
    ) {
      removeFromServerPool({
        listingId: listing.id,
        listingNo: listing.listingNo,
        pageUrl: listing.sourceUrl,
      });
      return res.json({
        removedSold: true,
        listingId: listing.id,
        fetchNote: 'İlan satıldığı veya yayından kaldırıldığı için listeden otomatik kaldırıldı.',
      });
    }

    let urlContextNotes = '';
    if (!scraped.fetchedOk && hasAiKey()) {
      try {
        const ai = getAiClient();
        const resolve = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: `Bu araç ilanının gerçek iç detaylarını (ilan no, tam açıklama, boya/değişen listesi, tramer tutarı, ağır hasar durumu, satıcı tipi, masraf notları) getir. Eğer sayfaya ulaşılamıyorsa tahmin yapma, sadece boş veya ulaşılamadı yaz: ${listing.sourceUrl}`,
          tools: [{ type: 'url_context' }, { type: 'google_search' }],
          store: false,
        });
        urlContextNotes = resolve.output_text ?? '';
      } catch {
        // Proceed with available data
      }
    }

    if (hasSoldOrRemovedSignal(urlContextNotes)) {
      removeFromServerPool({
        listingId: listing.id,
        listingNo: listing.listingNo,
        pageUrl: listing.sourceUrl,
      });
      return res.json({
        removedSold: true,
        listingId: listing.id,
        fetchNote: 'İlan satıldığı veya yayından kaldırıldığı için listeden kaldırıldı.',
      });
    }

    // 2) CRITICAL: Never hallucinate heavyDamage=true when bot wall blocks BOTH HTML scrape and URL context!
    const hasFreshEvidence =
      scraped.fetchedOk ||
      (urlContextNotes.trim().length >= 80 &&
        !/ulaşılamadı|erişilemedi|erişim engellendi|just a moment|bot koruması/i.test(urlContextNotes));

    if (!hasFreshEvidence || !hasAiKey()) {
      // If HTML scrape succeeded even without AI key, mark inspected deterministically
      if (scraped.fetchedOk) {
        const evidenceText = `${listing.title} ${scraped.extractedText}`;
        const explicitHeavyEvidence = hasHeavyDamageSignal(evidenceText);
        const tramerM = scraped.extractedText.match(
          /(?:tramer|hasar\s*kayd[ıi])[^\d]{0,24}(\d{1,3}(?:[.,]\d{3})+|\d{3,6})\s*(?:TL|₺)?/i
        );
        const repM =
          scraped.extractedText.match(/(\d+)\s*(?:par[çc]a\s*)?de[ğg]i[şs]en/i) ||
          scraped.extractedText.match(/de[ğg]i[şs]en\s*(?:par[çc]a)?\s*[:|\s]+\s*(\d+)/i);
        const paintM =
          scraped.extractedText.match(/(\d+)\s*(?:par[çc]a\s*)?boya(?:l[ıi])?/i) ||
          scraped.extractedText.match(/boyal[ıi]\s*(?:par[çc]a)?\s*[:|\s]+\s*(\d+)/i);

        const mergedDet: ListingInput = {
          ...listing,
          heavyDamage: explicitHeavyEvidence,
          tramerAmount: tramerM
            ? parseInt(tramerM[1].replace(/[.,]/g, ''), 10)
            : listing.tramerAmount,
          replacedPartsCount: repM ? parseInt(repM[1], 10) : listing.replacedPartsCount,
          paintedPartsCount: paintM ? parseInt(paintM[1], 10) : listing.paintedPartsCount,
          damageSummary: explicitHeavyEvidence
            ? 'İlan sayfasında ağır hasar / pert kaydı tespit edildi.'
            : 'İç sayfa denetlendi — ağır hasar kaydı tespit edilmedi.',
          rawDetailsFetched: true,
        };
        const { distanceKm, breakdown } = scoreListing(mergedDet, preferences);
        const dealerAnalysis = evaluateDealerEconomics(mergedDet, preferences);
        const updatedDet: AnalyzedListing = {
          ...listing,
          ...mergedDet,
          distanceKm,
          scoreTotal: breakdown.total,
          scoreBreakdown: breakdown,
          dealerAnalysis,
          watchStatus: breakdown.disqualifiedReason
            ? 'elendi'
            : listing.watchStatus === 'elendi' && !explicitHeavyEvidence
              ? 'yeni'
              : listing.watchStatus,
          updatedAtIso: new Date().toISOString(),
        };
        if (
          serverPool.some(
            (item) =>
              item.id === updatedDet.id ||
              (updatedDet.listingNo && item.listingNo === updatedDet.listingNo)
          )
        ) {
          mergeIntoServerPool([updatedDet], preferences);
        }
        return res.json({
          listing: updatedDet,
          detailsVerified: true,
          fetchNote: 'Sayfa iç detayları okundu ve Denetlendi olarak işaretlendi.',
        });
      }

      return res.json({
        listing,
        detailsVerified: false,
        fetchNote:
          'Platform bot koruması nedeniyle sunucu bu ilanın içine doğrudan erişemedi; mevcut temiz kayıt korundu. Opera Köprüsü v1.6 ile "İç Detayları Denetle" çalıştırabilirsiniz.',
      });
    }

    const ai = getAiClient();
    const detailPrompt = [
      `Mevcut Özet: ${listing.title} · ${listing.price} TL · ${listing.city}`,
      `Kaynak URL: ${listing.sourceUrl}`,
      scraped.extractedText ? `Sayfa İçeriği:\n${scraped.extractedText.slice(0, 8000)}` : '',
      urlContextNotes ? `URL Çözümleme:\n${urlContextNotes.slice(0, 4000)}` : '',
    ]
      .filter(Boolean)
      .join('\n\n---\n\n');

    const analysis = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction:
        'Sen ikinci el oto ekspertiz analistisin. KRİTİK KURAL: heavyDamage alanını YALNIZCA ilan metninde açıkça "ağır hasarlı", "pert kayıtlı", "çekme/hurda belgeli" veya "şase/podye işlemli" ifadesi varsa true yap. Metinde "ağır hasar kaydı yoktur", "ağır hasarlı değildir", "belirtilmedi" yazıyorsa veya hasar bilgisi görünmüyorsa KESİNLİKLE false döndür; asla varsayımla aracı kırmızı listeye alma.',
      input: `Bu ilanın iç detaylarını çıkar ve JSON olarak ver.\n\n${detailPrompt}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: LISTING_ANALYSIS_SCHEMA,
      },
      store: false,
    });

    const parsed = JSON.parse(analysis.output_text?.trim() || '{}') as Partial<ListingInput>;

    // Deterministic cross-check: never let Gemini turn a clean car red unless real evidence text confirms heavy damage
    const evidenceText = `${listing.title} ${scraped.extractedText} ${urlContextNotes}`;
    const explicitHeavyEvidence = hasHeavyDamageSignal(evidenceText);
    const verifiedHeavyDamage = explicitHeavyEvidence ? true : false;

    const merged: ListingInput = {
      ...listing,
      listingNo:
        parsed.listingNo ||
        listing.listingNo ||
        extractListingNoFromUrlOrText(`${listing.sourceUrl} ${scraped.extractedText}`),
      title: parsed.title || listing.title,
      brandModel: parsed.brandModel || listing.brandModel,
      year: Number(parsed.year) || listing.year,
      price: Number(parsed.price) || listing.price,
      estimatedMarketValue:
        Number(parsed.estimatedMarketValue) || listing.estimatedMarketValue,
      estimatedExpense:
        typeof parsed.estimatedExpense === 'number'
          ? parsed.estimatedExpense
          : listing.estimatedExpense,
      mileageKm: Number(parsed.mileageKm) || listing.mileageKm,
      fuelType: parsed.fuelType || listing.fuelType,
      transmission: parsed.transmission || listing.transmission,
      city: parsed.city || listing.city,
      district: parsed.district || listing.district,
      heavyDamage: verifiedHeavyDamage,
      tramerAmount:
        typeof parsed.tramerAmount === 'number'
          ? parsed.tramerAmount
          : listing.tramerAmount,
      paintedPartsCount:
        typeof parsed.paintedPartsCount === 'number'
          ? parsed.paintedPartsCount
          : listing.paintedPartsCount,
      replacedPartsCount:
        typeof parsed.replacedPartsCount === 'number'
          ? parsed.replacedPartsCount
          : listing.replacedPartsCount,
      damageSummary: parsed.damageSummary || listing.damageSummary,
      expenseSummary: parsed.expenseSummary || listing.expenseSummary,
      verdict: parsed.verdict || listing.verdict,
      pros: Array.isArray(parsed.pros) && parsed.pros.length > 0 ? parsed.pros : listing.pros,
      cons: Array.isArray(parsed.cons) && parsed.cons.length > 0 ? parsed.cons : listing.cons,
      rawDetailsFetched: true,
    };

    const { distanceKm, breakdown } = scoreListing(merged, preferences);
    const dealerAnalysis = evaluateDealerEconomics(merged, preferences);
    const updated: AnalyzedListing = {
      ...listing,
      ...merged,
      distanceKm,
      scoreTotal: breakdown.total,
      scoreBreakdown: breakdown,
      dealerAnalysis,
      watchStatus:
        breakdown.disqualifiedReason
          ? 'elendi'
          : listing.watchStatus === 'elendi' && !verifiedHeavyDamage
            ? 'yeni'
            : listing.watchStatus,
      updatedAtIso: new Date().toISOString(),
    };

    if (serverPool.some((item) => item.id === updated.id || (updated.listingNo && item.listingNo === updated.listingNo))) {
      mergeIntoServerPool([updated], preferences);
    }

    return res.json({ listing: updated, detailsVerified: true, fetchNote: scraped.fetchNote });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'İlan iç detayları alınamadı.';
    const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
    return res.status(status).json({ error: message });
  }
});

/**
 * Comparable Peer Test for a specific vehicle:
 * Searches lowest-priced peers matching model + nearby year (±1) + nearby KM (±40k)
 * on Arabam.com, Google Search & the existing pool, adds them as benchmark peers, and returns ranked comparables.
 */
app.post('/api/scout/peer-compare', async (req, res) => {
  try {
    const listing = req.body?.listing as AnalyzedListing | undefined;
    const preferences: RadarPreferences = req.body?.preferences ?? DEFAULT_PREFERENCES;

    if (!listing) {
      return res.status(400).json({ error: 'Emsal testi için araç bilgisi gereklidir.' });
    }

    const comparableLinks = buildComparableSearchLinks(listing, preferences);
    const liveCandidates: DiscoveredCandidate[] = [];
    const seen = new Set<string>();

    // 1) Try live lowest-price Arabam.com crawl for this exact model + year + KM
    const arRes = await fetchHtmlWithTimeout(comparableLinks.arabamUrl, 5000);
    if (arRes.ok) {
      const $ = cheerio.load(arRes.html);
      const nextDataRaw = $('script#__NEXT_DATA__').html()?.trim();
      if (nextDataRaw) {
        try {
          walkJsonForListings(JSON.parse(nextDataRaw), 'arabam', 'Türkiye Geneli', liveCandidates, seen);
        } catch {
          // Ignore malformed JSON
        }
      }
      $('tr.listing-list-item, div.listing-card, a[href*="/ilan/"]').each((_, el) => {
        let node = $(el);
        const linkEl = node.is('a') ? node : node.find('a[href*="/ilan/"]').first();
        const href = linkEl.attr('href');
        if (!href || !href.includes('/ilan/')) return;
        const fullUrl = href.startsWith('http')
          ? href.split('?')[0]
          : `https://www.arabam.com${href.split('?')[0]}`;
        if (seen.has(fullUrl)) return;
        if (node.is('a')) {
          let p = node.parent();
          for (let step = 0; step < 6 && p.length > 0; step++) {
            const pText = p.text().replace(/\s+/g, ' ').trim();
            if (pText.length <= 1600 && /(\d{1,3}(?:\.\d{3})+|\d{6,8})\s*TL/i.test(pText)) {
              node = p;
              break;
            }
            p = p.parent();
          }
        }
        const rowText = node.text().replace(/\s+/g, ' ').trim();
        if (hasSoldOrRemovedSignal(rowText)) return;
        const pm = rowText.match(/(\d{1,3}(?:\.\d{3})+|\d{6,8})\s*TL/i);
        if (!pm) return;
        const price = parseInt(pm[1].replace(/\./g, ''), 10);
        if (price < 100000 || price > 5000000) return;
        const ym = rowText.match(/\b(199\d|20[0-2]\d)\b/);
        const kmM = rowText.match(/(\d{1,3}(?:\.\d{3})+|\d{4,6})\s*km/i);
        const lno = extractListingNoFromUrlOrText(fullUrl);
        seen.add(fullUrl);
        liveCandidates.push({
          id: `peer-ar-${lno || liveCandidates.length}-${Date.now()}`,
          platform: 'arabam',
          listingNo: lno,
          title: linkEl.text().trim().slice(0, 140) || rowText.slice(0, 120),
          url: fullUrl,
          snippet: rowText.slice(0, 200),
          city: 'Türkiye Geneli',
          priceHint: price,
          yearHint: ym ? parseInt(ym[1], 10) : listing.year,
          kmHint: kmM ? parseInt(kmM[1].replace(/\./g, ''), 10) : listing.mileageKm,
          heavyDamageRisk: hasHeavyDamageSignal(rowText),
          publishedHint: 'Emsal Tarama',
        });
      });
    }

    // 2) Supplement with fast Gemini Google Search if live crawl yielded < 4 peers
    if (liveCandidates.length < 4 && hasAiKey()) {
      try {
        const ai = getAiClient();
        const searchRes = await withTimeout(
          ai.interactions.create({
            model: 'gemini-4-hydrogen',
            input: `(site:sahibinden.com/ilan OR site:arabam.com/ilan) "${comparableLinks.modelQuery}" ${comparableLinks.yearMin} OR ${listing.year} ${Math.round(listing.mileageKm / 1000)} bin km en ucuz fiyat satılık ağır hasarsız. Her bulunan gerçek ilanın URL, başlık, fiyat, yıl, km, şehir bilgisini özetle.`,
            tools: [{ type: 'google_search' }],
            store: false,
          }),
          9000,
          'Emsal karşılaştırma araması'
        );
        const citations = extractUrlCitations(
          searchRes as unknown as { steps?: Array<Record<string, unknown>> }
        );
        if (searchRes.output_text) {
          const fmt = await withTimeout(
            ai.interactions.create({
              model: 'gemini-4-hydrogen',
              input: `Aşağıdaki arama çıktısından gerçek emsal ilanları JSON listesine çevir.\n\n${searchRes.output_text.slice(0, 9000)}\n\nURL:\n${JSON.stringify(citations.slice(0, 20))}`,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: DISCOVERY_SCHEMA,
              },
              store: false,
            }),
            7500,
            'Emsal biçimlendirme'
          );
          const parsed = JSON.parse(fmt.output_text?.trim() || '{}') as {
            candidates?: Array<Omit<DiscoveredCandidate, 'id'>>;
          };
          for (const item of parsed.candidates ?? []) {
            if (!item.url || seen.has(item.url)) continue;
            seen.add(item.url);
            liveCandidates.push({
              id: `peer-gs-${liveCandidates.length}-${Date.now()}`,
              platform:
                item.platform === 'sahibinden' || item.platform === 'arabam'
                  ? item.platform
                  : 'sahibinden',
              listingNo: item.listingNo || extractListingNoFromUrlOrText(`${item.url} ${item.title}`),
              title: item.title,
              url: item.url,
              snippet: item.snippet,
              city: item.city || 'Türkiye Geneli',
              priceHint: typeof item.priceHint === 'number' ? item.priceHint : null,
              yearHint: typeof item.yearHint === 'number' ? item.yearHint : listing.year,
              kmHint: typeof item.kmHint === 'number' ? item.kmHint : listing.mileageKm,
              heavyDamageRisk: Boolean(item.heavyDamageRisk),
              publishedHint: 'Emsal Tarama',
            });
          }
        }
      } catch {
        // Non-fatal: continue with pool peers + Arabam results
      }
    }

    const nowIso = new Date().toISOString();
    const newBenchmarks: AnalyzedListing[] = liveCandidates
      .filter((c) => typeof c.priceHint === 'number' && c.priceHint >= 100000 && c.priceHint <= 5000000)
      .map((c, idx) => {
        const year = c.yearHint || listing.year;
        const km = c.kmHint || listing.mileageKm;
        const price = c.priceHint!;
        const estMarket = estimateBaselineMarketValue(c.title, year, km);
        const input: ListingInput = {
          platform: c.platform,
          listingNo: c.listingNo,
          sourceUrl: c.url,
          title: c.title,
          brandModel: listing.brandModel || c.title.slice(0, 60),
          year,
          price,
          estimatedMarketValue: estMarket,
          estimatedExpense: 8000,
          mileageKm: km,
          fuelType: listing.fuelType || 'Dizel / Benzin',
          transmission: listing.transmission || 'Manuel',
          city: c.city || 'Türkiye Geneli',
          district: 'Merkez',
          listingDateStr: c.publishedHint || 'Emsal',
          daysAgo: 3,
          heavyDamage: c.heavyDamageRisk,
          tramerAmount: 0,
          paintedPartsCount: 0,
          replacedPartsCount: 0,
          damageSummary: c.heavyDamageRisk ? 'Ağır hasar sinyali.' : 'Emsal muadil ilanı.',
          expenseSummary: 'Emsal referans aracı.',
          verdict: c.snippet || 'Muadil emsal kıyaslaması için eklendi.',
          pros: [],
          cons: [],
          rawDetailsFetched: false,
        };
        const { distanceKm, breakdown } = scoreListing(input, preferences);
        return {
          ...input,
          id: `peer-${c.platform}-${c.listingNo || idx}-${Date.now()}`,
          distanceKm,
          scoreTotal: breakdown.total,
          scoreBreakdown: breakdown,
          poolRole: 'benchmark',
          watchStatus: 'yeni',
          personalNote: c.listingNo ? `Emsal İlan No: #${c.listingNo}` : 'Emsal Muadil',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
      });

    const filteredBenchmarks = newBenchmarks.filter((b) => !isExcludedNonTargetVehicle(b));
    if (filteredBenchmarks.length > 0) {
      mergeIntoServerPool(filteredBenchmarks, preferences);
    }

    const peerComparison = findNearestPeers(listing, serverPool, 10);

    // Mark the target listing in serverPool as peersChecked
    let updatedListing: AnalyzedListing = {
      ...listing,
      peersChecked: true,
      peersCheckedAtIso: nowIso,
      peerCount: peerComparison.totalMatchedCount > 0 ? peerComparison.totalMatchedCount : listing.peerCount,
      peerMedianPrice: peerComparison.medianPeerPrice ?? listing.peerMedianPrice,
    };
    const poolIdx = serverPool.findIndex(
      (item) => item.id === listing.id || (listing.listingNo && item.listingNo === listing.listingNo)
    );
    if (poolIdx >= 0) {
      serverPool[poolIdx] = {
        ...serverPool[poolIdx],
        peersChecked: true,
        peersCheckedAtIso: nowIso,
        peerCount:
          peerComparison.totalMatchedCount > 0
            ? peerComparison.totalMatchedCount
            : serverPool[poolIdx].peerCount,
        peerMedianPrice: peerComparison.medianPeerPrice ?? serverPool[poolIdx].peerMedianPrice,
      };
      updatedListing = serverPool[poolIdx];
      saveServerPool();
    }

    return res.json({
      comparableLinks,
      peerComparison,
      updatedListing,
      newBenchmarks: filteredBenchmarks,
      fetchedLiveCount: filteredBenchmarks.length,
      note:
        filteredBenchmarks.length > 0
          ? `${filteredBenchmarks.length} yeni yakın model/KM emsali çekildi ve kıyaslandı.`
          : 'Mevcut havuzdaki yakın model/KM muadilleriyle kıyaslandı; en güncel en ucuz liste için aşağıdaki Sahibinden/Arabam butonunu açabilirsiniz.',
    });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Emsal kıyaslaması yapılamadı.',
    });
  }
});

// Keep legacy /api/scout/discover alias for direct search discovery
app.post('/api/scout/discover', async (req, res) => {
  try {
    const preferences: RadarPreferences = req.body?.preferences ?? DEFAULT_PREFERENCES;
    const platformFilter: string = req.body?.platformFilter || 'all';
    const brandHint: string =
      typeof req.body?.brandHint === 'string' ? req.body.brandHint.trim() : '';

    const ai = getAiClient();
    const platformTargets =
      platformFilter === 'all'
        ? 'sahibinden.com ve arabam.com'
        : `${platformFilter}.com`;

    const queryPrompt = [
      `Türkiye ikinci el otomobil sitelerinde (${platformTargets}) aşağıdaki kriterlere uyan güncel ilanları Google Search ile ara ve bul:`,
      `- Şehirler: ${preferences.targetCities.join(', ')}`,
      `- Fiyat Aralığı: ${preferences.minPrice.toLocaleString('tr-TR')} TL ile ${preferences.maxPrice.toLocaleString('tr-TR')} TL arası`,
      `- Kilometre ve Model: 70.000 km üzeri, 2000 model ve üzeri, üretimi durmuş klasik araçlar ve elektrikli araçlar hariç`,
      `- Güncellik: Son ${preferences.maxDaysOld} gün içinde veya en güncel aktif ilanlar`,
      preferences.excludeHeavyDamage ? '- Ağır hasar / pert kaydı olmayan araçlar' : '',
      brandHint ? `- Özellikle marka/model odağı: ${brandHint}` : '',
      'Her bulduğun ilan için gerçek URL, varsa ilan numarası, başlık, şehir, tahmini fiyat, yıl/km bilgisi ve kısa özet ver.',
    ]
      .filter(Boolean)
      .join('\n');

    const searchInteraction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: queryPrompt,
      tools: [{ type: 'google_search' }],
      store: false,
    });

    const groundedText = searchInteraction.output_text ?? '';
    const citations = extractUrlCitations(
      searchInteraction as unknown as { steps?: Array<Record<string, unknown>> }
    );

    if (!groundedText && citations.length === 0) {
      return res.status(502).json({
        error: 'Canlı arama şu an sonuç döndüremedi.',
      });
    }

    const formatInteraction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: `Aşağıdaki canlı arama çıktısından ve URL listesinden yapılandırılmış aday ilan listesi üret.\n\nÇıktı:\n${groundedText}\n\nKaynaklar:\n${JSON.stringify(citations)}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: DISCOVERY_SCHEMA,
      },
      store: false,
    });

    const parsed = JSON.parse(formatInteraction.output_text?.trim() || '{}') as {
      candidates?: Array<Omit<DiscoveredCandidate, 'id'>>;
      marketAdvice?: string;
    };

    const candidates: DiscoveredCandidate[] = (parsed.candidates ?? [])
      .filter((c) => detectPlatformFromInput(c.url || c.title) !== 'letgo')
      .map((c, idx) => ({
        id: `disc-${Date.now()}-${idx}`,
        platform:
          c.platform === 'sahibinden' || c.platform === 'arabam'
            ? c.platform
            : detectPlatformFromInput(c.url || c.title) === 'arabam'
              ? 'arabam'
              : 'sahibinden',
        listingNo: c.listingNo || extractListingNoFromUrlOrText(`${c.url} ${c.title}`),
        title: c.title,
        url: c.url,
        snippet: c.snippet,
        city: c.city || preferences.baseCity,
        priceHint: typeof c.priceHint === 'number' ? c.priceHint : null,
        yearHint: typeof c.yearHint === 'number' ? c.yearHint : null,
        kmHint: typeof c.kmHint === 'number' ? c.kmHint : null,
        heavyDamageRisk: Boolean(c.heavyDamageRisk),
        publishedHint: c.publishedHint || `Son ${preferences.maxDaysOld} gün`,
      }))
      .filter(
        (c) =>
          !isExcludedNonTargetVehicle({
            platform: c.platform,
            title: c.title,
            brandModel: c.title,
            year: c.yearHint ?? undefined,
            price: c.priceHint ?? undefined,
            mileageKm: c.kmHint ?? undefined,
          })
      );

    return res.json({
      candidates,
      citations,
      marketAdvice: parsed.marketAdvice || '',
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Canlı keşif sırasında bir hata oluştu.';
    const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
    return res.status(status).json({ error: message });
  }
});

/**
 * Shared sweep runner usable by both manual API calls and 7/24 background autopilot daemon.
 */
async function executeAutopilotCycle(source: 'daemon' | 'manual') {
  if (cycleRunning) {
    return {
      fetchedCount: 0,
      addedCount: 0,
      hotDealsCount: 0,
      summary: 'Tarama döngüsü zaten çalışıyor.',
    };
  }
  cycleRunning = true;
  try {
    const prefs = autopilotState.preferences ?? DEFAULT_PREFERENCES;
    const arabamRes = await crawlArabamLive(prefs, 3);

    const rawCandidates: DiscoveredCandidate[] = [...arabamRes.candidates];

    // Also probe Google Search when Gemini key is available (bounded timeout so HTTP never hits 504)
    let geminiNote = '';
    if (hasAiKey()) {
      try {
        const ai = getAiClient();
        const searchRes = await withTimeout(
          ai.interactions.create({
            model: 'gemini-4-hydrogen',
            input: `Türkiye ikinci el otomobil sitelerinde (sahibinden.com ve arabam.com) şu kriterlere uyan en güncel ilanları bul ve URL, ilan no, fiyat, yıl, km, şehir ver: ${prefs.targetCities.join(', ')}, ${prefs.minPrice}-${prefs.maxPrice} TL, 70.000 km üzeri, 2000 model ve üzeri, üretimi durmuş/klasik ve elektrikli araçlar hariç, son ${prefs.maxDaysOld} gün, ağır hasarsız.`,
            tools: [{ type: 'google_search' }],
            store: false,
          }),
          14000,
          'Otonom web arama'
        );
        const citations = extractUrlCitations(
          searchRes as unknown as { steps?: Array<Record<string, unknown>> }
        );
        if (searchRes.output_text) {
          const fmt = await withTimeout(
            ai.interactions.create({
              model: 'gemini-4-hydrogen',
              input: `Aşağıdaki çıktı ve URL listesinden yapılandırılmış ilan listesi çıkar.\n\n${searchRes.output_text.slice(0, 10000)}\n\nURL:\n${JSON.stringify(citations.slice(0, 25))}`,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: DISCOVERY_SCHEMA,
              },
              store: false,
            }),
            9000,
            'Otonom sonuç biçimlendirme'
          );
          const parsed = JSON.parse(fmt.output_text?.trim() || '{}') as {
            candidates?: Array<Omit<DiscoveredCandidate, 'id'>>;
          };
          for (const item of parsed.candidates ?? []) {
            rawCandidates.push({
              id: `auto-gs-${rawCandidates.length}-${Date.now()}`,
              platform:
                item.platform === 'sahibinden' || item.platform === 'arabam'
                  ? item.platform
                  : 'sahibinden',
              listingNo:
                item.listingNo || extractListingNoFromUrlOrText(`${item.url} ${item.title}`),
              title: item.title,
              url: item.url,
              snippet: item.snippet,
              city: item.city || prefs.baseCity,
              priceHint: typeof item.priceHint === 'number' ? item.priceHint : null,
              yearHint: typeof item.yearHint === 'number' ? item.yearHint : null,
              kmHint: typeof item.kmHint === 'number' ? item.kmHint : null,
              heavyDamageRisk: Boolean(item.heavyDamageRisk),
              publishedHint: item.publishedHint || `Son ${prefs.maxDaysOld} gün`,
            });
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        geminiNote = msg.includes('429')
          ? 'Gemini arama kotası dolu (429)'
          : msg.includes('zaman aşımı')
            ? 'Google Search zaman aşımı'
            : 'Google Search yanıt vermedi';
      }
    }

    const nowIso = new Date().toISOString();
    const converted: AnalyzedListing[] = rawCandidates
      .filter((c) => c.platform !== 'letgo')
      .filter((c) => !c.priceHint || (c.priceHint >= 100000 && c.priceHint <= 5000000))
      .map((c, idx) => {
        const year = c.yearHint || 2015;
        const km = c.kmHint && (c.kmHint < 1970 || c.kmHint > 2027) ? c.kmHint : 155000;
        const price = c.priceHint || 440000;
        const estMarket = estimateBaselineMarketValue(c.title, year, km);
        const input: ListingInput = {
          platform: c.platform,
          listingNo: c.listingNo,
          sourceUrl: c.url,
          title: c.title,
          brandModel: c.title.slice(0, 80),
          year,
          price,
          estimatedMarketValue: estMarket,
          estimatedExpense: 8000,
          mileageKm: km,
          fuelType: c.fuelHint || 'Dizel / Benzin',
          transmission: c.transmissionHint || 'Manuel',
          city: c.city || prefs.baseCity,
          district: c.district || 'Merkez',
          listingDateStr: c.publishedHint || `Son ${prefs.maxDaysOld} gün`,
          daysAgo: c.daysAgoHint ?? 1,
          heavyDamage: c.heavyDamageRisk,
          tramerAmount: 0,
          paintedPartsCount: 0,
          replacedPartsCount: 0,
          damageSummary: c.heavyDamageRisk
            ? 'Otonom taramada ağır hasar sinyali yakalandı.'
            : 'Otonom nöbetçi tarafından yakalandı.',
          expenseSummary: 'Standart bakım payı (~8.000 TL) öngörüldü.',
          verdict: c.snippet || 'Otonom taramadan eklendi.',
          pros: [],
          cons: [],
          rawDetailsFetched: false,
        };
        const { distanceKm, breakdown } = scoreListing(input, prefs);
        const dealerAnalysis = evaluateDealerEconomics(input, prefs);
        return {
          ...input,
          id: `auto-${c.platform}-${c.listingNo || idx}-${Date.now()}`,
          distanceKm,
          scoreTotal: breakdown.total,
          scoreBreakdown: breakdown,
          dealerAnalysis,
          watchStatus: (breakdown.disqualifiedReason ? 'elendi' : 'yeni') as AnalyzedListing['watchStatus'],
          personalNote: c.listingNo ? `İlan No: ${c.listingNo}` : '',
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
      })
      .filter((item) => !isExcludedNonTargetVehicle(item));

    const { addedCount, hotDealsCount } = mergeIntoServerPool(converted, prefs);
    const summary =
      converted.length > 0
        ? `${converted.length} ilan tarandı, ${addedCount} yeni kayıt eklendi, ${hotDealsCount} yüksek kârlı fırsat hazır.`
        : `Bulut sunucusu portal bot korumasına takıldı (Arabam: ${arabamRes.report.status}${geminiNote ? `, ${geminiNote}` : ''}). Derin tarama için Opera Köprüsü (v1.6) eklentisini kullanın.`;

    autopilotState.lastRunIso = nowIso;
    autopilotState.nextRunIso = autopilotState.enabled
      ? new Date(Date.now() + autopilotState.intervalMinutes * 60_000).toISOString()
      : null;
    autopilotState.totalCycles += 1;
    autopilotState.lastSummary = summary;
    autopilotState.recentLogs = [
      {
        atIso: nowIso,
        source,
        fetchedCount: converted.length,
        addedCount,
        hotDealsCount,
        summary,
      },
      ...autopilotState.recentLogs,
    ].slice(0, 25);
    saveAutopilotState();

    return {
      fetchedCount: converted.length,
      addedCount,
      hotDealsCount,
      summary,
    };
  } finally {
    cycleRunning = false;
  }
}

function scheduleAutopilotDaemon() {
  if (autopilotTimer) {
    clearInterval(autopilotTimer);
    autopilotTimer = null;
  }
  if (!autopilotState.enabled) {
    autopilotState.nextRunIso = null;
    return;
  }
  const ms = Math.max(5, autopilotState.intervalMinutes) * 60_000;
  autopilotState.nextRunIso = new Date(Date.now() + ms).toISOString();
  autopilotTimer = setInterval(() => {
    executeAutopilotCycle('daemon').catch(() => {});
  }, ms);
}

scheduleAutopilotDaemon();

// Autopilot status & caught server pool sync
app.get('/api/autopilot/status', (_req, res) => {
  const hotDeals = serverPool
    .filter(
      (c) =>
        c.scoreBreakdown.eligible &&
        (c.dealerAnalysis?.dealerCall === 'KESİN AL / PAZARLIĞA OTUR' ||
          c.scoreTotal >= 82)
    )
    .slice(0, 25);

  return res.json({
    enabled: autopilotState.enabled,
    intervalMinutes: autopilotState.intervalMinutes,
    lastRunIso: autopilotState.lastRunIso,
    nextRunIso: autopilotState.nextRunIso,
    totalCycles: autopilotState.totalCycles,
    poolCount: serverPool.length,
    hotDealsCount: hotDeals.length,
    bridgeTokenConfigured: isBridgeTokenConfigured(),
    bridgeTokenSource: getEnvBridgeToken()
      ? 'env'
      : bridgeConfig
        ? 'claimed'
        : 'none',
    lastSummary: autopilotState.lastSummary,
    recentLogs: autopilotState.recentLogs,
    recentHotDeals: hotDeals,
  });
});

app.get('/api/autopilot/pool', (_req, res) => {
  return res.json({
    listings: serverPool.slice(0, 3000),
    total: serverPool.length,
  });
});

app.delete('/api/autopilot/pool', (_req, res) => {
  serverPool = [];
  saveServerPool();
  return res.json({ ok: true, total: 0 });
});

app.delete('/api/autopilot/sold', (_req, res) => {
  const before = serverPool.length;
  serverPool = serverPool.filter(
    (item) =>
      !hasSoldOrRemovedSignal(
        `${item.title || ''} ${item.verdict || ''} ${item.damageSummary || ''}`
      )
  );
  const removedCount = before - serverPool.length;
  if (removedCount > 0) saveServerPool();
  return res.json({ ok: true, removedCount, total: serverPool.length });
});

app.post('/api/autopilot/config', (req, res) => {
  const enabled =
    typeof req.body?.enabled === 'boolean'
      ? req.body.enabled
      : autopilotState.enabled;
  const intervalMinutes =
    typeof req.body?.intervalMinutes === 'number'
      ? Math.max(5, Math.min(120, Math.round(req.body.intervalMinutes)))
      : autopilotState.intervalMinutes;
  const prefs = req.body?.preferences as RadarPreferences | undefined;

  autopilotState.enabled = enabled;
  autopilotState.intervalMinutes = intervalMinutes;
  if (prefs) {
    autopilotState.preferences = prefs;
    serverPool = applyBenchmarksAndRescore(serverPool, prefs);
    saveServerPool();
  }
  scheduleAutopilotDaemon();
  saveAutopilotState();

  return res.json({
    ok: true,
    enabled: autopilotState.enabled,
    intervalMinutes: autopilotState.intervalMinutes,
    nextRunIso: autopilotState.nextRunIso,
  });
});

app.post('/api/autopilot/run-now', async (req, res) => {
  if (req.body?.preferences) {
    autopilotState.preferences = req.body.preferences;
  }
  const result = await executeAutopilotCycle('manual');
  return res.json({
    ok: true,
    ...result,
    poolCount: serverPool.length,
  });
});

// Secure Bridge Token Setup & Opera Extension ZIP Download
app.post('/api/bridge/claim', (req, res) => {
  const customToken =
    typeof req.body?.token === 'string' && req.body.token.trim().length >= 12
      ? req.body.token.trim()
      : crypto.randomBytes(20).toString('hex');

  const salt = crypto.randomBytes(16).toString('hex');
  const tokenHash = hashToken(customToken, salt);
  saveBridgeConfig({
    salt,
    tokenHash,
    createdAtIso: new Date().toISOString(),
  });

  return res.json({
    ok: true,
    bridgeToken: customToken,
  });
});

app.post('/api/bridge/opera-extension.zip', (req, res) => {
  const token =
    typeof req.body?.bridgeToken === 'string' ? req.body.bridgeToken.trim() : '';
  if (!verifyBridgeToken(token)) {
    return res.status(401).json({
      error: 'Geçerli köprü güvenlik anahtarı gereklidir.',
    });
  }

  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  const origin = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
    ? process.env.APP_URL
    : `${proto}://${host}`;
  const prefs = (req.body?.preferences as RadarPreferences) ?? autopilotState.preferences;

  const entries = buildOperaExtensionEntries(origin, token, prefs);
  const zipBuf = buildStoreZipBuffer(entries);

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="egeoto-opera-koprusu.zip"'
  );
  return res.send(zipBuf);
});

// CORS preflight & authenticated push from Opera browser extension or bookmarklet
function applyBridgeCors(req: express.Request, res: express.Response) {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const allowedOrigin =
    origin.startsWith('chrome-extension://') ||
    origin.startsWith('extension://') ||
    origin.startsWith('moz-extension://') ||
    (host && origin.includes(host)) ||
    origin === 'https://www.sahibinden.com' ||
    origin === 'https://www.arabam.com' ||
    origin === 'https://www.letgo.com' ||
    origin === 'https://letgo.com';

  if (allowedOrigin && origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization'
    );
  }
}

app.options('/api/bridge/uninspected', (req, res) => {
  applyBridgeCors(req, res);
  return res.status(204).end();
});

app.get('/api/bridge/uninspected', (req, res) => {
  applyBridgeCors(req, res);
  const authHeader =
    typeof req.headers.authorization === 'string'
      ? req.headers.authorization
      : '';
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';
  if (!verifyBridgeToken(token)) {
    return res.status(401).json({ error: 'Yetkisiz tarayıcı köprüsü isteği.' });
  }

  const uninspected = serverPool
    .filter(
      (item) =>
        !item.rawDetailsFetched &&
        item.poolRole !== 'benchmark' &&
        Boolean(item.sourceUrl) &&
        /^https?:\/\//i.test(item.sourceUrl)
    )
    .sort((a, b) => b.scoreTotal - a.scoreTotal)
    .slice(0, 100)
    .map((item) => ({
      id: item.id,
      platform: item.platform,
      listingNo: item.listingNo,
      sourceUrl: item.sourceUrl,
      title: item.title,
    }));

  return res.json({ ok: true, listings: uninspected, total: uninspected.length });
});

app.options('/api/ingest/browser-push', (req, res) => {
  applyBridgeCors(req, res);
  return res.status(204).end();
});

app.post('/api/ingest/browser-push', (req, res) => {
  applyBridgeCors(req, res);
  const authHeader =
    typeof req.headers.authorization === 'string'
      ? req.headers.authorization
      : '';
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';

  if (!verifyBridgeToken(token)) {
    return res.status(401).json({
      error: 'Yetkisiz tarayıcı köprüsü isteği: geçersiz köprü anahtarı.',
    });
  }

  // Handle sold/removed listing signal from Opera Bridge detail page
  if (req.body?.action === 'remove-sold' || req.body?.soldRemoved === true) {
    const pageUrl = typeof req.body?.pageUrl === 'string' ? req.body.pageUrl : '';
    const listingNo = typeof req.body?.listingNo === 'string' ? req.body.listingNo : '';
    const { removedCount, removedIds } = removeFromServerPool({ listingNo, pageUrl });
    return res.json({
      ok: true,
      removedSold: true,
      removedCount,
      removedIds,
      listingNo,
      pageUrl,
    });
  }

  // Handle Electronics Radar push from Opera Bridge v1.9 (Sahibinden 3G iPhone/PS5/Laptop + Letgo İzmir/Didim cookie lock)
  if (req.body?.domain === 'electronics') {
    const rawBulkText =
      typeof req.body?.rawBulkText === 'string' ? req.body.rawBulkText : '';
    if (!rawBulkText.trim()) {
      return res.status(400).json({ error: 'Aktarılacak elektronik ilan metni boş.' });
    }
    const platformHint = (req.body?.platform || 'auto') as ElectronicsPlatform | 'auto';
    const categoryHint = (req.body?.categoryHint || 'auto') as ElectronicsCategory | 'auto';
    const cityFallback =
      req.body?.cityFallback === 'Didim'
        ? 'Didim'
        : req.body?.cityFallback === 'İzmir'
          ? 'İzmir'
          : undefined;
    const parsedInputs = parseRawElectronicsText(rawBulkText, {
      platformHint,
      categoryHint,
      cityFallback,
      defaultUrl: typeof req.body?.pageUrl === 'string' ? req.body.pageUrl : '',
      isDetailPage: Boolean(req.body?.isDetailPage),
      priceVerified: Boolean(req.body?.priceVerified),
    });
    const { addedCount } = mergeIntoElectronicsPool(parsedInputs);
    return res.json({
      ok: true,
      domain: 'electronics',
      importedCount: parsedInputs.length,
      addedCount,
      totalPool: electronicsPool.length,
      listings: electronicsPool.slice(0, 120),
    });
  }

  const rawBulkText =
    typeof req.body?.rawBulkText === 'string' ? req.body.rawBulkText : '';
  const platformHint = (req.body?.platform || 'auto') as PlatformId | 'auto';
  const pageUrl = typeof req.body?.pageUrl === 'string' ? req.body.pageUrl : '';
  const isDetailPage = Boolean(req.body?.isDetailPage);
  const poolRole =
    req.body?.poolRole === 'benchmark' ? 'benchmark' : 'target';

  if (!rawBulkText.trim()) {
    return res.status(400).json({ error: 'Aktarılacak ilan metni boş.' });
  }

  const prefs = autopilotState.preferences ?? DEFAULT_PREFERENCES;
  const effectiveHint =
    platformHint !== 'auto'
      ? platformHint
      : detectPlatformFromInput(pageUrl) !== 'manuel'
        ? detectPlatformFromInput(pageUrl)
        : 'auto';

  const parsed = parseBulkSearchText(rawBulkText, effectiveHint, prefs, {
    poolRole,
    detailPageUrl: pageUrl,
    isDetailPage,
  });

  if (parsed.length === 0) {
    return res.json({
      ok: true,
      importedCount: 0,
      hotDealsCount: 0,
      message: 'Sayfada fiyatlı araç ilanı eşleşmedi.',
    });
  }

  const { addedCount, hotDealsCount } = mergeIntoServerPool(parsed, prefs);
  const nowIso = new Date().toISOString();
  const roleLabel = poolRole === 'benchmark' ? 'Emsal/Muadil' : 'Hedef Tarama';
  const summary = `Opera Köprüsü (${effectiveHint} · ${roleLabel}): ${parsed.length} ilan çözümlendi, ${addedCount} yeni araç eklendi.`;
  autopilotState.lastRunIso = nowIso;
  autopilotState.lastSummary = summary;
  const entry: AutopilotLogEntry = {
    atIso: nowIso,
    source: 'opera-bridge',
    fetchedCount: parsed.length,
    addedCount,
    hotDealsCount,
    summary,
  };
  autopilotState.recentLogs = [entry, ...autopilotState.recentLogs].slice(0, 25);
  saveAutopilotState();

  return res.json({
    ok: true,
    importedCount: parsed.length,
    addedCount,
    hotDealsCount,
    listings: parsed,
  });
});

// --- Electronics Radar REST API ---
app.get('/api/electronics/pool', (_req, res) => {
  return res.json({
    ok: true,
    listings: electronicsPool,
    total: electronicsPool.length,
    searchLinks: buildElectronicsSearchLinks(),
  });
});

app.delete('/api/electronics/pool', (_req, res) => {
  electronicsPool = [];
  saveElectronicsPool();
  return res.json({ ok: true, total: 0 });
});

app.delete('/api/electronics/item/:id', (req, res) => {
  const id = String(req.params.id || '');
  electronicsPool = electronicsPool.filter((x) => x.id !== id);
  saveElectronicsPool();
  return res.json({ ok: true, total: electronicsPool.length });
});

app.post('/api/electronics/item', (req, res) => {
  const id = typeof req.body?.id === 'string' ? req.body.id : '';
  if (!id) return res.status(400).json({ error: 'İlan kimliği eksik.' });
  let updated: ElectronicsListing | null = null;
  electronicsPool = electronicsPool.map((item) => {
    if (item.id !== id) return item;
    updated = {
      ...item,
      watchStatus: (['yeni', 'favori', 'gorusuldu', 'elendi'].includes(req.body?.watchStatus)
        ? req.body.watchStatus
        : item.watchStatus) as ElectronicsWatchStatus,
      personalNote:
        typeof req.body?.personalNote === 'string'
          ? req.body.personalNote.slice(0, 1500)
          : item.personalNote,
      rawDetailsFetched:
        typeof req.body?.rawDetailsFetched === 'boolean'
          ? req.body.rawDetailsFetched
          : item.rawDetailsFetched,
      peersChecked:
        typeof req.body?.peersChecked === 'boolean'
          ? req.body.peersChecked
          : item.peersChecked,
      updatedAtIso: new Date().toISOString(),
    };
    return updated;
  });
  if (!updated) return res.status(404).json({ error: 'Elektronik ilan bulunamadı.' });
  saveElectronicsPool();
  return res.json({ ok: true, listing: updated });
});

app.post('/api/electronics/bulk-import', (req, res) => {
  const rawText = typeof req.body?.rawText === 'string' ? req.body.rawText : '';
  if (!rawText.trim()) {
    return res.status(400).json({ error: 'Yapıştırılan ilan metni boş.' });
  }
  const platformHint = (req.body?.platformHint || 'auto') as ElectronicsPlatform | 'auto';
  const categoryHint = (req.body?.categoryHint || 'auto') as ElectronicsCategory | 'auto';
  const cityFallback =
    req.body?.cityFallback && ['İzmir', 'Aydın', 'Didim', 'Kuşadası', 'Manisa'].includes(req.body.cityFallback)
      ? (req.body.cityFallback as ElectronicsCity)
      : undefined;

  const parsed = parseRawElectronicsText(rawText, {
    platformHint,
    categoryHint,
    cityFallback,
  });

  if (parsed.length === 0) {
    return res.json({
      ok: true,
      importedCount: 0,
      addedCount: 0,
      message:
        'Kriterlere uyan ilan bulunamadı (iPhone 11+, PlayStation 5, Bilgisayar ve İzmir/Didim öncelikli Ege kuralları uygulanır; TV, PS4, aksesuar ve gerçek dışı düşük fiyatlar elenir).',
      listings: electronicsPool,
    });
  }

  const { addedCount, mergedListings } = mergeIntoElectronicsPool(parsed);
  return res.json({
    ok: true,
    importedCount: parsed.length,
    addedCount,
    listings: mergedListings,
  });
});

app.post('/api/electronics/verify-price', async (req, res) => {
  const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
  const target = electronicsPool.find((x) => x.id === id);
  if (!target) {
    return res.status(404).json({ error: 'İlan havuzda bulunamadı.' });
  }
  const sourceUrl = (target.sourceUrl || '').trim();
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(sourceUrl);
  } catch {
    return res.json({
      ok: true,
      verified: false,
      blocked: false,
      message: 'Bu kayıtta doğrudan ilan linki yok; arama sonucu üzerinden eklendiği için fiyatı elle kontrol edin.',
      listing: target,
      listings: electronicsPool,
    });
  }

  const host = parsedUrl.hostname.toLowerCase();
  const isAllowed =
    parsedUrl.protocol === 'https:' &&
    (host === 'sahibinden.com' ||
      host.endsWith('.sahibinden.com') ||
      host === 'letgo.com' ||
      host.endsWith('.letgo.com'));

  if (!isAllowed) {
    return res.json({
      ok: true,
      verified: false,
      blocked: false,
      message: 'Yalnızca Sahibinden ve Letgo ilan linkleri doğrulanabilir.',
      listing: target,
      listings: electronicsPool,
    });
  }

  try {
    const resp = await fetchHtmlWithTimeout(sourceUrl, 8000);
    if (!resp.ok || !resp.html || resp.html.length < 300) {
      return res.json({
        ok: true,
        verified: false,
        blocked: true,
        message: 'Site bot koruması nedeniyle canlı fiyat çekilemedi. İlanı açıp kontrol edin veya Opera Köprüsü v1.9 ile tarayın.',
        listing: target,
        listings: electronicsPool,
      });
    }

    const $ = cheerio.load(resp.html);
    const pageText = $('body').text().replace(/\s+/g, ' ').trim();
    if (isSoldElectronicsText($('title').text() + ' ' + pageText.slice(0, 600))) {
      electronicsPool = electronicsPool.filter((x) => x.id !== id);
      saveElectronicsPool();
      return res.json({
        ok: true,
        verified: true,
        soldRemoved: true,
        message: 'İlan satılmış veya yayından kaldırılmış görünüyor; havuzdan temizlendi.',
        listings: electronicsPool,
      });
    }

    let extractedPrice: number | null = null;
    // 1) JSON-LD offers.price
    $('script[type="application/ld+json"]').each((_, el) => {
      if (extractedPrice) return;
      try {
        const json = JSON.parse($(el).html() || '{}');
        const list = Array.isArray(json) ? json : [json];
        for (const obj of list) {
          const offerPrice = obj?.offers?.price ?? obj?.offers?.[0]?.price;
          const n = typeof offerPrice === 'number' ? offerPrice : Number(String(offerPrice || '').replace(/[^\d.]/g, ''));
          if (Number.isFinite(n) && n >= 1500) {
            extractedPrice = Math.round(n);
            break;
          }
        }
      } catch {}
    });

    // 2) Meta price tags
    if (!extractedPrice) {
      const metaVal =
        $('meta[property="product:price:amount"]').attr('content') ||
        $('meta[property="og:price:amount"]').attr('content') ||
        '';
      const n = Number(String(metaVal).replace(/[^\d.]/g, ''));
      if (Number.isFinite(n) && n >= 1500) extractedPrice = Math.round(n);
    }

    // 3) Dedicated price element selectors
    if (!extractedPrice) {
      const priceText =
        $('.classifiedInfo h3, .classified-price-wrapper, [data-aut-id="itemPrice"], td.searchResultsPriceValue')
          .first()
          .text()
          .replace(/\s+/g, ' ')
          .trim();
      if (priceText) {
        extractedPrice = parsePriceTry(priceText, target.estimatedMarketValue);
      }
    }

    if (
      !extractedPrice ||
      !isRealisticElectronicsPrice(
        target.category,
        target.brandModel,
        target.storageOrSpec,
        extractedPrice,
        Boolean(target.isForeignDevice)
      )
    ) {
      return res.json({
        ok: true,
        verified: false,
        blocked: true,
        message: 'Sayfadan güvenilir tekil fiyat okunamadı (doğrulama veya dinamik içerik). Opera Köprüsü v1.9 ile tarayın.',
        listing: target,
        listings: electronicsPool,
      });
    }

    const oldPrice = target.price;
    const mergedInputs: ElectronicsListingInput[] = electronicsPool.map((item) =>
      item.id === id
        ? {
            ...item,
            price: extractedPrice!,
            priceVerified: true,
            rawDetailsFetched: true,
          }
        : item
    );
    const metaMap = new Map<
      string,
      { id: string; watchStatus: ElectronicsWatchStatus; personalNote: string; createdAtIso: string }
    >();
    for (const prev of electronicsPool) {
      metaMap.set(prev.listingNo || prev.sourceUrl || prev.id, {
        id: prev.id,
        watchStatus: prev.watchStatus,
        personalNote: prev.personalNote,
        createdAtIso: prev.createdAtIso,
      });
    }
    const rescored = applyElectronicsBenchmarksAndScore(mergedInputs, metaMap);
    rescored.sort((a, b) => b.scoreTotal - a.scoreTotal || b.marketDiffPercent - a.marketDiffPercent);
    electronicsPool = rescored;
    saveElectronicsPool();
    const updated = electronicsPool.find((x) => x.id === id) || null;
    const changedNote =
      oldPrice !== extractedPrice
        ? `Fiyat güncellendi: ${oldPrice.toLocaleString('tr-TR')} TL → ${extractedPrice.toLocaleString('tr-TR')} TL.`
        : `Fiyat doğrulandı: ${extractedPrice.toLocaleString('tr-TR')} TL (birebir eşleşti).`;

    return res.json({
      ok: true,
      verified: true,
      priceChanged: oldPrice !== extractedPrice,
      oldPrice,
      newPrice: extractedPrice,
      message: changedNote,
      listing: updated,
      listings: electronicsPool,
    });
  } catch {
    return res.json({
      ok: true,
      verified: false,
      blocked: true,
      message: 'Bağlantı sırasında ilan fiyatı doğrulanamadı; lütfen doğrudan ilana girip kontrol edin.',
      listing: target,
      listings: electronicsPool,
    });
  }
});

app.post('/api/electronics/discover', async (req, res) => {
  const mode = typeof req.body?.mode === 'string' ? req.body.mode : 'all';
  const jobs: Array<{ q: string; cat: ElectronicsCategory; plat: ElectronicsPlatform | 'auto'; city?: ElectronicsCity }> = [];

  if (mode === 'all' || mode === 'sahibinden') {
    jobs.push(
      { q: 'sahibinden izmir iphone 13 TL', cat: 'telefon', plat: 'sahibinden', city: 'İzmir' },
      { q: 'sahibinden izmir iphone 14 TL', cat: 'telefon', plat: 'sahibinden', city: 'İzmir' },
      { q: 'sahibinden izmir iphone 12 TL', cat: 'telefon', plat: 'sahibinden', city: 'İzmir' },
      { q: 'sahibinden izmir ps5 TL', cat: 'playstation', plat: 'sahibinden', city: 'İzmir' },
      { q: 'sahibinden izmir laptop macbook TL', cat: 'bilgisayar', plat: 'sahibinden', city: 'İzmir' },
      { q: 'sahibinden didim iphone TL', cat: 'telefon', plat: 'sahibinden', city: 'Didim' },
      { q: 'sahibinden didim ps5 TL', cat: 'playstation', plat: 'sahibinden', city: 'Didim' },
      { q: 'sahibinden didim laptop bilgisayar TL', cat: 'bilgisayar', plat: 'sahibinden', city: 'Didim' }
    );
  }
  if (mode === 'all' || mode === 'letgo-izmir') {
    jobs.push(
      { q: 'letgo izmir iphone TL', cat: 'telefon', plat: 'letgo', city: 'İzmir' },
      { q: 'letgo izmir ps5 TL', cat: 'playstation', plat: 'letgo', city: 'İzmir' },
      { q: 'letgo izmir laptop macbook TL', cat: 'bilgisayar', plat: 'letgo', city: 'İzmir' }
    );
  }
  if (mode === 'all' || mode === 'letgo-didim') {
    jobs.push(
      { q: 'letgo didim iphone TL', cat: 'telefon', plat: 'letgo', city: 'Didim' },
      { q: 'letgo didim ps5 TL', cat: 'playstation', plat: 'letgo', city: 'Didim' },
      { q: 'letgo didim laptop bilgisayar TL', cat: 'bilgisayar', plat: 'letgo', city: 'Didim' }
    );
  }

  const settled = await Promise.allSettled(
    jobs.map((job) => discoverElectronicsViaDuckDuckGo(job.q, job.cat, job.plat, job.city))
  );

  const collected: ElectronicsListingInput[] = [];
  for (const s of settled) {
    if (s.status === 'fulfilled' && Array.isArray(s.value)) {
      collected.push(...s.value);
    }
  }

  const { addedCount, mergedListings } =
    collected.length > 0
      ? mergeIntoElectronicsPool(collected)
      : { addedCount: 0, mergedListings: electronicsPool };

  const shCount = collected.filter((x) => x.platform === 'sahibinden').length;
  const lgCount = collected.filter((x) => x.platform === 'letgo').length;
  const izmirCount = collected.filter((x) => x.city === 'İzmir').length;
  const didimCount = collected.filter((x) => x.city === 'Didim').length;

  return res.json({
    ok: true,
    foundCount: collected.length,
    addedCount,
    sahibindenCount: shCount,
    letgoCount: lgCount,
    izmirCount,
    didimCount,
    totalPool: mergedListings.length,
    listings: mergedListings,
    message:
      collected.length > 0
        ? `${collected.length} ilan bulundu (${shCount} Sahibinden, ${lgCount} Letgo · ${izmirCount} İzmir, ${didimCount} Didim), ${addedCount} yeni kayıt eklendi. İlan fiyatlarını teyit etmek için "Doğrula" düğmesini kullanabilirsiniz.`
        : 'Bot korumalı siteler sunucu IP adresini kısıtladı. Opera Köprüsü v1.9 ile doğrulanmış Sahibinden (İzmir+Aydın/Didim Son 3 Gün: iPhone, PS5, Laptop) ve Letgo (c15001/c15097/c15020 + İzmir/Didim konum çerezi) sekmelerinden tarama yapılır.',
  });
});

// Ensure unknown /api/* routes and Express errors always return JSON (never HTML)
app.use('/api', (_req, res) => {
  return res.status(404).json({ error: 'API uç noktası bulunamadı.' });
});

app.use(
  (
    err: unknown,
    req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    if (req.path.startsWith('/api')) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Beklenmeyen sunucu hatası.',
      });
    }
    return res.status(500).send('Sunucu hatası');
  }
);

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // Vite 8 unconditionally opens a WebSocket to :24678 in /@vite/client even when
    // hmr: false and ws: false. Stub wsTransport connect/disconnect/send while keeping
    // transport.connect() so plugins like vite-plugin-pwa don't hit SendBeforeConnectError.
    app.get('/@vite/client', async (req, res, next) => {
      try {
        const transformed = await vite.transformRequest(req.originalUrl || '/@vite/client');
        if (!transformed?.code) return next();
        const patched = transformed.code
          .replace(
            'await wsTransport.connect(handlers);',
            'return /* WebSocket HMR disabled for proxy environment */;'
          )
          .replace('await wsTransport.disconnect();', 'return;')
          .replace('wsTransport.send(data);', 'return;');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(patched);
      } catch (err) {
        return next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Özgünerdey Business server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
