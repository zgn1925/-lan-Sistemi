import type { RadarPreferences } from '../types/radar.ts';
import { buildPlatformSearchLinks, normalizeTurkish } from './scoring.ts';
import type { ZipEntryInput } from './zipBuilder.ts';

function buildMultiPagePlan(preferences: RadarPreferences) {
  const minP = Math.round(preferences.minPrice);
  const maxP = Math.round(preferences.maxPrice);
  const links = buildPlatformSearchLinks(preferences);

  const shBase = links.find((l) => l.platform === 'sahibinden')?.url ?? '';

  const arabamCityMap: Record<string, string> = {
    izmir: 'izmir',
    manisa: 'manisa',
    aydin: 'aydin',
    denizli: 'denizli',
    balikesir: 'balikesir',
  };
  const arabamSlugs = preferences.targetCities
    .map((c) => arabamCityMap[normalizeTurkish(c)])
    .filter(Boolean);
  if (arabamSlugs.length === 0) arabamSlugs.push('izmir');

  // Arabam: path-based province (/izmir, /manisa, ...) — BOTH Son 24 saat (days=1) & Son 3 gün (days=3)
  const targetArabamStarts = arabamSlugs.flatMap((slug) => [
    `https://www.arabam.com/ikinci-el/otomobil/${slug}?minPrice=${minP}&maxPrice=${maxP}&days=1&take=50&sort=startedAt.desc`,
    `https://www.arabam.com/ikinci-el/otomobil/${slug}?minPrice=${minP}&maxPrice=${maxP}&days=3&take=50&sort=startedAt.desc`,
  ]);

  const targetSahibindenStarts = shBase ? [shBase] : [];

  // Broader Turkey-wide equivalent (muadil) pool for F/P peer medians
  const shHeavy = preferences.excludeHeavyDamage ? '&a116446=false' : '';
  const benchmarkSahibindenStarts = [
    `https://www.sahibinden.com/otomobil?price_min=${minP}&price_max=${maxP}&date=7days${shHeavy}&pagingSize=50&sorting=date_desc`,
  ];
  const benchmarkArabamStarts = [
    `https://www.arabam.com/ikinci-el/otomobil?minPrice=${minP}&maxPrice=${maxP}&days=7&take=50&sort=startedAt.desc`,
  ];

  return {
    minPrice: minP,
    maxPrice: maxP,
    targetCities: preferences.targetCities,
    targetGroups: [
      { platform: 'arabam', startUrls: targetArabamStarts, maxPagesPerStart: 40, stepSize: 1 },
      { platform: 'sahibinden', startUrls: targetSahibindenStarts, maxPagesPerStart: 60, stepSize: 50 },
    ],
    benchmarkGroups: [
      { platform: 'arabam', startUrls: benchmarkArabamStarts, maxPagesPerStart: 30, stepSize: 1 },
      { platform: 'sahibinden', startUrls: benchmarkSahibindenStarts, maxPagesPerStart: 40, stepSize: 50 },
    ],
    patrolStarts: [
      targetArabamStarts[0],
      targetSahibindenStarts[0],
    ].filter(Boolean),
  };
}

function buildElectronicsCrawlPlan() {
  return {
    sahibinden: [
      {
        category: 'telefon',
        city: 'İzmir',
        cityId: 35,
        url: 'https://www.sahibinden.com/cep-telefonu-modeller-apple?address_city=35&date=3days&pagingSize=50&sorting=date_desc',
        fallbackUrl: 'https://www.sahibinden.com/kelime-ile-arama?query_text=iphone&address_city=35&date=3days&pagingSize=50&sorting=date_desc',
        label: 'Sahibinden İzmir — iPhone 11+ (Son 3 Gün)',
        maxPages: 10,
      },
      {
        category: 'telefon',
        city: 'Didim',
        cityId: 9,
        url: 'https://www.sahibinden.com/cep-telefonu-modeller-apple?address_city=9&date=3days&pagingSize=50&sorting=date_desc',
        fallbackUrl: 'https://www.sahibinden.com/kelime-ile-arama?query_text=iphone&address_city=9&date=3days&pagingSize=50&sorting=date_desc',
        label: 'Sahibinden Aydın / Didim — iPhone 11+ (Son 3 Gün)',
        maxPages: 5,
      },
      {
        category: 'playstation',
        city: 'İzmir',
        cityId: 35,
        url: 'https://www.sahibinden.com/kelime-ile-arama?query_text=playstation+5&address_city=35&date=3days&pagingSize=50&sorting=date_desc',
        fallbackUrl: 'https://www.sahibinden.com/kelime-ile-arama?query_text=ps5&address_city=35&date=3days&pagingSize=50&sorting=date_desc',
        label: 'Sahibinden İzmir — PlayStation 5 (Son 3 Gün)',
        maxPages: 6,
      },
      {
        category: 'playstation',
        city: 'Didim',
        cityId: 9,
        url: 'https://www.sahibinden.com/kelime-ile-arama?query_text=playstation+5&address_city=9&date=3days&pagingSize=50&sorting=date_desc',
        fallbackUrl: 'https://www.sahibinden.com/kelime-ile-arama?query_text=ps5&address_city=9&date=3days&pagingSize=50&sorting=date_desc',
        label: 'Sahibinden Aydın / Didim — PlayStation 5 (Son 3 Gün)',
        maxPages: 4,
      },
      {
        category: 'bilgisayar',
        city: 'İzmir',
        cityId: 35,
        url: 'https://www.sahibinden.com/bilgisayar-dizustu-notebook?address_city=35&date=3days&pagingSize=50&sorting=date_desc',
        fallbackUrl: 'https://www.sahibinden.com/kelime-ile-arama?query_text=laptop&address_city=35&date=3days&pagingSize=50&sorting=date_desc',
        label: 'Sahibinden İzmir — Laptop / Bilgisayar (Son 3 Gün)',
        maxPages: 8,
      },
      {
        category: 'bilgisayar',
        city: 'Didim',
        cityId: 9,
        url: 'https://www.sahibinden.com/bilgisayar-dizustu-notebook?address_city=9&date=3days&pagingSize=50&sorting=date_desc',
        fallbackUrl: 'https://www.sahibinden.com/kelime-ile-arama?query_text=laptop&address_city=9&date=3days&pagingSize=50&sorting=date_desc',
        label: 'Sahibinden Aydın / Didim — Laptop / Bilgisayar (Son 3 Gün)',
        maxPages: 4,
      },
    ],
    letgoIzmir: [
      { category: 'telefon', city: 'İzmir', cityId: 35, lat: 38.4237, lon: 27.1428, query: 'iphone', url: 'https://www.letgo.com/iphone-ios-telefon_c15001', isCategoryUrl: true },
      { category: 'playstation', city: 'İzmir', cityId: 35, lat: 38.4237, lon: 27.1428, query: 'ps5', url: 'https://www.letgo.com/arama?category_id=15097&query_text=ps5&isSearchCall=true', isCategoryUrl: true },
      { category: 'bilgisayar', city: 'İzmir', cityId: 35, lat: 38.4237, lon: 27.1428, query: 'laptop', url: 'https://www.letgo.com/dizustu-bilgisayar_c15020', isCategoryUrl: true },
    ],
    letgoDidim: [
      { category: 'telefon', city: 'Didim', cityId: 9, lat: 37.3679, lon: 27.2564, query: 'iphone', url: 'https://www.letgo.com/iphone-ios-telefon_c15001', isCategoryUrl: true },
      { category: 'playstation', city: 'Didim', cityId: 9, lat: 37.3679, lon: 27.2564, query: 'ps5', url: 'https://www.letgo.com/arama?category_id=15097&query_text=ps5&isSearchCall=true', isCategoryUrl: true },
      { category: 'bilgisayar', city: 'Didim', cityId: 9, lat: 37.3679, lon: 27.2564, query: 'laptop', url: 'https://www.letgo.com/dizustu-bilgisayar_c15020', isCategoryUrl: true },
    ],
  };
}

export function buildOperaExtensionEntries(
  appOrigin: string,
  bridgeToken: string,
  preferences: RadarPreferences
): ZipEntryInput[] {
  const cleanOrigin = appOrigin.replace(/\/+$/, '');
  const crawlPlan = buildMultiPagePlan(preferences);
  const electronicsPlan = buildElectronicsCrawlPlan();

  const manifestJson = JSON.stringify(
    {
      manifest_version: 3,
      name: 'Özgünerdey Business — Opera Otonom Köprüsü',
      version: '1.9.0',
      description:
        'Araçlarda sadece Sahibinden & Arabam.com tarar; Elektronikte (iPhone 11+, PS5, Laptop/Bilgisayar) doğrulanmış Sahibinden (İzmir & Aydın/Didim Son 3 Gün) ve çerezle konum kilitleyen Letgo (c15001, c15097, c15020) adreslerini kullanır.',
      permissions: ['activeTab', 'tabs', 'storage', 'alarms', 'scripting', 'cookies'],
      host_permissions: [
        'https://www.sahibinden.com/*',
        'https://www.arabam.com/*',
        'https://www.letgo.com/*',
        'https://letgo.com/*',
        'https://*.run.app/*',
        'https://*.web.app/*',
        'https://*.firebaseapp.com/*',
        'https://*.vercel.app/*',
        'https://*.onrender.com/*',
        'http://localhost:*/*',
        `${cleanOrigin}/*`,
      ],
      background: {
        service_worker: 'background.js',
      },
      action: {
        default_popup: 'popup.html',
        default_title: 'Özgünerdey Business Köprüsü v1.9',
      },
      content_scripts: [
        {
          matches: [
            'https://www.sahibinden.com/*',
            'https://www.arabam.com/*',
          ],
          js: ['content.js'],
          run_at: 'document_idle',
        },
        {
          matches: [
            'https://www.letgo.com/*',
            'https://letgo.com/*',
          ],
          js: ['letgo_content.js'],
          run_at: 'document_idle',
        },
        {
          matches: [
            'https://*.run.app/*',
            'https://*.web.app/*',
            'https://*.firebaseapp.com/*',
            'https://*.vercel.app/*',
            'https://*.onrender.com/*',
            'http://localhost:*/*',
            `${cleanOrigin}/*`,
          ],
          js: ['app_bridge.js'],
          run_at: 'document_idle',
          all_frames: true,
        },
      ],
    },
    null,
    2
  );

  const contentJs = `(() => {
  if (window.__egeOtoBridgeInjected) return;
  window.__egeOtoBridgeInjected = true;

  function normTr(str) {
    return String(str || '')
      .toLocaleLowerCase('tr-TR')
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ş/g, 's')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c')
      .replace(/[^a-z0-9\\s]/g, ' ')
      .replace(/\\s+/g, ' ')
      .trim();
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function detectPlatform() {
    const h = location.hostname.toLowerCase();
    if (h.includes('sahibinden')) return 'sahibinden';
    if (h.includes('arabam')) return 'arabam';
    return 'manuel';
  }

  function isCloudflareOrBotWall() {
    const title = (document.title || '').toLowerCase();
    const body = (document.body && document.body.innerText ? document.body.innerText : '').slice(0, 1400).toLowerCase();
    return (
      title.includes('just a moment') ||
      title.includes('bir dakika') ||
      body.includes('olağan dışı erişim') ||
      body.includes('olagan disi erisim') ||
      body.includes('checking your browser') ||
      body.includes('insan olduğunuzu doğrulayın') ||
      body.includes('access denied')
    );
  }

  function isSoldText(raw) {
    const n = normTr(raw);
    if (!n) return false;
    const phrases = [
      'bu ilan yayindan kaldirildi',
      'ilan yayindan kaldirildi',
      'bu ilan artik yayinda degil',
      'ilan yayinda degil',
      'ilana ulasilamiyor',
      'yayin suresi doldu',
      'satilmistir',
      'arac satildi',
      'ilan satildi',
      'satis yapildi',
      'kapora alindi',
      'rezerve edildi',
    ];
    if (phrases.some((p) => n.includes(p))) return true;
    return /\\bsatildi\\b/.test(n) && !/\\bsatilik\\b/.test(n);
  }

  function extractListingNo(urlOrText) {
    const s = String(urlOrText || '');
    const sh = s.match(/sahibinden\\.com\\/[^\\s|]*?-(\\d{8,11})(?:\\/detay|\\b|\\?)/i);
    if (sh) return sh[1];
    const ar = s.match(/arabam\\.com\\/ilan\\/(?:[^\\s|]*?\\/)?(\\d{7,10})(?:[?#\\s|]|$)/i);
    if (ar) return ar[1];
    return '';
  }

  function findCardContainerWithPrice(linkEl, maxDepth) {
    let p = linkEl;
    for (let i = 0; i < (maxDepth || 8) && p && p !== document.body; i++) {
      const t = (p.innerText || '').replace(/\\s+/g, ' ').trim();
      if (t.length >= 15 && t.length <= 1600 && /(\\d{1,3}(?:[.,]\\d{3})+|\\d{6,8})\\s*(?:TL|₺)/i.test(t)) {
        return p;
      }
      p = p.parentElement;
    }
    return null;
  }

  function setNativeInputValue(inputEl, val) {
    if (!inputEl) return;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(inputEl, String(val));
    else inputEl.value = String(val);
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function isElementVisible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function clickByText(selectors, regex) {
    const nodes = Array.from(document.querySelectorAll(selectors));
    for (const el of nodes) {
      if (!isElementVisible(el)) continue;
      const txt = (el.innerText || el.textContent || el.getAttribute('aria-label') || '').trim();
      if (regex.test(normTr(txt))) {
        el.click();
        return true;
      }
    }
    return false;
  }

  async function ensureArabamFiltersIfNeeded() {
    if (detectPlatform() !== 'arabam') return;
    const url = new URL(location.href);
    const hasCityPath = /\\/ikinci-el\\/otomobil\\/(izmir|manisa|aydin|denizli|balikesir)/i.test(url.pathname);
    const isTargetSearch = /\\/ikinci-el\\/otomobil/i.test(url.pathname);
    if (!isTargetSearch) return;

    // If user opened generic /ikinci-el/otomobil without city or without days=1, try clicking Izmir + Son 24 Saat in sidebar if visible
    if (!hasCityPath) {
      const cityLink = document.querySelector('a[href*="/ikinci-el/otomobil/izmir"]');
      if (cityLink && isElementVisible(cityLink)) {
        cityLink.click();
        await sleep(2200);
        return;
      }
    }
    if (!url.searchParams.has('days')) {
      const dayLink = document.querySelector('a[href*="days=1"]');
      if (dayLink && isElementVisible(dayLink)) {
        dayLink.click();
        await sleep(2000);
      } else {
        clickByText('label, a, button, span', /^son 24 saat$/);
        await sleep(1800);
      }
    }
  }

  function isElectricOrJunkText(text) {
    const n = normTr(text);
    if (!n) return false;
    const patterns = [
      /\\belektrikli\\b/, /\\byakit[:|\\s]+elektrik\\b/, /\\btam elektrik\\b/, /100\\s*elektrik/,
      /\\bvolta\\b/, /\\bcitroen\\s*ami\\b/, /\\bami\\s*peps\\b/, /\\brenault\\s*zoe\\b/,
      /\\bdacia\\s*spring\\b/, /\\btogg\\b/, /\\btesla\\b/, /\\byuki\\b/, /\\barora\\b/,
      /\\breeder\\b/, /\\breev\\b/, /\\brelive\\b/, /\\bkuba\\b/, /\\bekobis\\b/,
      /\\bregal\\s*raptor\\b/, /\\bskywell\\b/, /\\bbyd\\b/, /\\bmicrocar\\b/, /\\bev[12345]\\b/,
      /\\boto\\s*lastik\\b/, /\\bkis\\s*lastigi\\b/, /\\byaz\\s*lastigi\\b/, /\\blastik\\s*jant\\b/,
      /\\bcelik\\s*jant\\b/, /\\bjant\\s*takim/, /\\byedek\\s*parca\\b/, /\\bcikma\\s*parca\\b/,
      /\\boto\\s*teyp\\b/, /\\bkoltuk\\s*kilifi\\b/, /\\bportbagaj\\b/, /\\bmotosiklet\\b/,
      /\\bscooter\\b/, /\\bmoped\\b/, /\\btrink\\s*sat\\b/, /\\baksesuar\\b/,
    ];
    return patterns.some((rx) => rx.test(n));
  }

  function isYearLikeKm(num) {
    return Number.isFinite(num) && num >= 1970 && num <= 2027;
  }

  function hasSuspiciousLowKm(kmRaw) {
    const digits = String(kmRaw || '').replace(/[^\\d]/g, '');
    if (digits.length < 4) return false;
    const val = parseInt(digits, 10);
    if (!Number.isFinite(val) || isYearLikeKm(val)) return false;
    return val > 0 && val < 70000;
  }

  function readNestedProps(node) {
    let km = node.km || node.kilometers || node.mileage || '';
    let year = node.year || node.modelYear || '';
    if (Array.isArray(node.properties)) {
      for (const p of node.properties) {
        if (!p || typeof p !== 'object') continue;
        const n = String(p.name || p.key || '').toLowerCase();
        const v = String(p.value || '');
        if (!year && (n.includes('yıl') || n.includes('yil') || n === 'year')) {
          const ym = v.match(/\\b(199\\d|20[0-2]\\d)\\b/);
          if (ym) year = ym[1];
        }
        if (!km && (n.includes('km') || n.includes('kilometre'))) {
          km = v;
        }
      }
    }
    return { km, year };
  }

  function walkJsonForCars(node, platform, out, seen) {
    if (!node || typeof node !== 'object' || out.length >= 600) return;
    if (Array.isArray(node)) {
      for (const item of node) walkJsonForCars(item, platform, out, seen);
      return;
    }
    const titleVal = node.title || node.modelName || node.subject || node.name;
    const priceVal = typeof node.price === 'number'
      ? node.price
      : (node.price && typeof node.price.value === 'number')
        ? node.price.value
        : typeof node.priceFormatted === 'string'
          ? parseInt(node.priceFormatted.replace(/[^\\d]/g, ''), 10)
          : null;
    const idVal = node.id || node.advertId || node.listingId;
    let urlVal = typeof node.url === 'string' ? node.url : (typeof node.link === 'string' ? node.link : '');

    if (typeof titleVal === 'string' && titleVal.length >= 5 && typeof priceVal === 'number' && priceVal >= 100000 && priceVal <= 5000000) {
      if (isSoldText(titleVal + ' ' + String(node.status || ''))) return;
      if (isElectricOrJunkText(titleVal + ' ' + String(node.description || ''))) return;
      if (urlVal && urlVal.startsWith('/')) {
        urlVal = platform === 'arabam'
          ? 'https://www.arabam.com' + urlVal
          : 'https://www.sahibinden.com' + urlVal;
      } else if (!urlVal && idVal && platform === 'arabam') {
        urlVal = 'https://www.arabam.com/ilan/' + idVal;
      } else if (!urlVal && idVal && platform === 'sahibinden') {
        urlVal = 'https://www.sahibinden.com/ilan/vasita-otomobil-' + idVal + '/detay';
      }

      const cityRaw = node.cityName || node.city || (node.location && node.location.cityName) || '';
      const distRaw = node.townName || node.district || (node.location && node.location.townName) || '';
      const { km: kmRaw, year: yearRaw } = readNestedProps(node);
      if (kmRaw && hasSuspiciousLowKm(kmRaw)) return;

      const key = (idVal ? String(idVal) : '') || urlVal || (platform + ':' + titleVal + ':' + priceVal);
      if (!seen.has(key)) {
        seen.add(key);
        const kmDigits = kmRaw ? String(kmRaw).replace(/[^\\d]/g, '') : '';
        const kmValid = kmDigits && !isYearLikeKm(parseInt(kmDigits, 10)) ? kmDigits + ' km' : '';
        const line = [
          titleVal.replace(/\\s+/g, ' ').trim(),
          priceVal + ' TL',
          yearRaw ? String(yearRaw) : '',
          kmValid,
          [cityRaw, distRaw].filter(Boolean).join(' / '),
          idVal ? 'İlan No: ' + idVal : '',
          urlVal
        ].filter(Boolean).join(' | ');
        out.push(line);
      }
    }
    for (const val of Object.values(node)) {
      if (val && typeof val === 'object') walkJsonForCars(val, platform, out, seen);
    }
  }

  async function scrollPageForMoreCards() {
    for (let i = 0; i < 3; i++) {
      window.scrollBy(0, Math.max(850, window.innerHeight * 0.9));
      await sleep(500);
    }
    window.scrollTo(0, 0);
  }

  function detectNextPageUrl(platform) {
    if (platform === 'sahibinden') {
      const nextEl =
        document.querySelector('a.prevNextBut[title*="Sonraki" i]') ||
        document.querySelector('ul.pageNaviButtons li:last-child a.prevNextBut');
      if (nextEl && nextEl.href && !nextEl.classList.contains('passive')) {
        return nextEl.href;
      }
    }
    if (platform === 'arabam') {
      const nextEl =
        document.querySelector('a[rel="next"]') ||
        document.querySelector('a[aria-label*="Sonraki" i]') ||
        document.querySelector('li.next:not(.disabled) a') ||
        Array.from(document.querySelectorAll('.pagination a, nav[aria-label*="page" i] a')).find((a) =>
          /sonraki|ileri|›|»/i.test((a.innerText || a.getAttribute('aria-label') || '').trim())
        );
      if (nextEl && nextEl.href && !nextEl.getAttribute('disabled')) {
        return nextEl.href;
      }
    }
    return '';
  }

  function extractFromPage() {
    const platform = detectPlatform();
    const isDetailPage = /\\/detay\\b|arabam\\.com\\/ilan\\//.test(location.href);

    if (isCloudflareOrBotWall()) {
      return {
        platform,
        pageUrl: location.href,
        isDetailPage,
        cloudflareBlocked: true,
        soldRemoved: false,
        extractedCount: 0,
        nextPageUrl: '',
        rawBulkText: '',
      };
    }

    const bodyTextFull = document.body && document.body.innerText ? document.body.innerText : '';
    const detailListingNo = extractListingNo(location.href);

    // Detect sold/removed detail pages automatically so Radar deletes them
    if (isDetailPage && isSoldText(bodyTextFull.slice(0, 3500))) {
      return {
        platform,
        pageUrl: location.href,
        listingNo: detailListingNo,
        isDetailPage: true,
        cloudflareBlocked: false,
        soldRemoved: true,
        extractedCount: 0,
        nextPageUrl: '',
        rawBulkText: '',
      };
    }

    const items = [];
    const seen = new Set();

    // 1. Sahibinden DOM first (exact table & gallery rows)
    if (platform === 'sahibinden') {
      document.querySelectorAll('tr.searchResultsItem[data-id], li.searchResultsItem[data-id], div.searchResultsItem[data-id]').forEach((row) => {
        if (row.classList.contains('nativeAd')) return;
        const rowText = (row.innerText || '').replace(/\\s+/g, ' ').trim();
        if (isSoldText(rowText) || isElectricOrJunkText(rowText)) return;

        const id = row.getAttribute('data-id') || '';
        const link = row.querySelector('a.classifiedTitle, a[href*="/ilan/"]');
        if (!link) return;
        const rawHref = link.href || '';
        const href = rawHref.includes('/detay') ? rawHref.split('?')[0] : rawHref;

        const tagCells = Array.from(row.querySelectorAll('td.searchResultsTagAttributeValue'))
          .map((el) => el.innerText.trim())
          .filter(Boolean);
        const modelPrefix = tagCells.join(' ');
        const priceEl = row.querySelector('td.searchResultsPriceValue, .classified-price-wrapper, [class*="price"]');
        let priceText = priceEl ? priceEl.innerText.replace(/\\s+/g, ' ').trim() : '';
        if (!/(\\d{1,3}(?:[.,]\\d{3})+|\\d{6,8})(?:,\\d{2})?\\s*(?:TL|₺)/i.test(priceText)) {
          const pm = rowText.match(/(\\d{1,3}(?:[.,]\\d{3})+|\\d{6,8})(?:,\\d{2})?\\s*(?:TL|₺)/i);
          priceText = pm ? pm[0] : '';
        }
        if (!priceText) return;

        const attrCells = Array.from(row.querySelectorAll('td.searchResultsAttributeValue'))
          .map((el) => el.innerText.replace(/\\s+/g, ' ').trim())
          .filter(Boolean);
        let yearText = '';
        let kmText = '';
        for (const val of attrCells) {
          const cleanedVal = val.replace(/\\s*km/i, '').trim();
          if (!yearText && /^(19[89]\\d|20[0-2]\\d)$/.test(cleanedVal)) {
            yearText = cleanedVal;
          } else if (!kmText && /^\\d{1,3}(\\.\\d{3})+$|^\\d{5,6}$/.test(cleanedVal)) {
            if (hasSuspiciousLowKm(cleanedVal)) return;
            kmText = cleanedVal + ' km';
          }
        }
        const locEl = row.querySelector('td.searchResultsLocationValue, .searchResultsLocationValue');
        const dateEl = row.querySelector('td.searchResultsDateValue, .searchResultsDateValue');
        const titleRaw = (link.innerText || '').trim() || rowText.slice(0, 120);
        const fullTitle = modelPrefix ? (modelPrefix + ' — ' + titleRaw) : titleRaw;
        const line = [
          fullTitle,
          priceText,
          yearText,
          kmText,
          locEl ? locEl.innerText.replace(/\\s+/g, ' ').trim() : '',
          dateEl ? dateEl.innerText.replace(/\\s+/g, ' ').trim() : '',
          id ? 'İlan No: ' + id : '',
          href,
        ].filter(Boolean).join(' | ');
        const key = id || href;
        if (key && !seen.has(key)) {
          seen.add(key);
          items.push(line);
        }
      });
    }

    // 2. Arabam.com structured table & resilient ancestor-walker DOM extraction (fixes 0/570 extraction)
    if (platform === 'arabam') {
      document.querySelectorAll('tr.listing-list-item, [data-testid*="listing"], div.listing-card').forEach((row) => {
        const link = row.querySelector('a[href*="/ilan/"]');
        if (!link) return;
        const cells = Array.from(row.querySelectorAll('td')).map((td) => td.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean);
        let text = '';
        if (cells.length >= 4) {
          const normalizedCells = cells.map((c) => (/^\\d{2,3}\\.\\d{3}$/.test(c) ? c + ' km' : c));
          text = normalizedCells.join(' | ');
        } else {
          text = (row.innerText || '').replace(/\\s+/g, ' ').trim();
        }
        if (isSoldText(text) || isElectricOrJunkText(text)) return;
        if (!/(\\d{1,3}(?:[.,]\\d{3})+|\\d{6,8})\\s*(?:TL|₺)/i.test(text)) return;
        const href = (link.href || '').split('?')[0];
        const lno = extractListingNo(href);
        const key = lno || href;
        if (key && !seen.has(key)) {
          seen.add(key);
          items.push(text + (lno ? ' | İlan No: ' + lno : '') + ' | ' + href);
        }
      });

      // Fallback ancestor walker for new Arabam card layouts where <a> sits inside nested divs
      document.querySelectorAll('a[href*="/ilan/"]').forEach((link) => {
        const href = (link.href || '').split('?')[0];
        const lno = extractListingNo(href);
        const key = lno || href;
        if (!key || seen.has(key)) return;
        const card = findCardContainerWithPrice(link, 8);
        if (!card) return;
        const text = (card.innerText || '').replace(/\\s+/g, ' ').trim();
        if (isSoldText(text) || isElectricOrJunkText(text)) return;
        if (!/(\\d{1,3}(?:[.,]\\d{3})+|\\d{6,8})\\s*(?:TL|₺)/i.test(text)) return;
        seen.add(key);
        items.push(text + (lno ? ' | İlan No: ' + lno : '') + ' | ' + href);
      });
    }

    // 3. Next.js __NEXT_DATA__ / JSON-LD supplement
    try {
      const nextEl = document.querySelector('script#__NEXT_DATA__');
      if (nextEl && nextEl.textContent) {
        walkJsonForCars(JSON.parse(nextEl.textContent), platform, items, seen);
      }
      document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
        try {
          if (s.textContent) walkJsonForCars(JSON.parse(s.textContent), platform, items, seen);
        } catch {}
      });
    } catch {}

    let bodySnapshot = (!isDetailPage && items.length > 0) ? items.join('\\n') : bodyTextFull.slice(0, 65000);
    let finalCount = items.length;

    if (isDetailPage) {
      const h1El = document.querySelector('h1, .classifiedDetailTitle h1, [data-testid="title"]');
      const detailTitle = h1El ? h1El.innerText.replace(/\\s+/g, ' ').trim() : '';
      const priceNode = document.querySelector('.classifiedInfo h3, [data-testid="price"], .product-price');
      const detailPrice = priceNode ? priceNode.innerText.replace(/\\s+/g, ' ').trim() : '';
      const specLines = Array.from(document.querySelectorAll('ul.classifiedInfoList li, .product-properties-details tr, [class*="property-item"]'))
        .map((el) => (el.innerText || '').replace(/\\s+/g, ': ').trim())
        .filter((s) => s.length >= 3 && s.length <= 160)
        .slice(0, 35);
      const descNode = document.querySelector('#classifiedDescription, [data-testid="description"], #tab-description');
      const descText = descNode ? descNode.innerText.replace(/\\s+/g, ' ').trim().slice(0, 5000) : '';
      const damageNode = document.querySelector('#classifiedProperties, .classified-tech-details, [class*="damage"], [class*="expertise"]');
      const damageText = damageNode ? damageNode.innerText.replace(/\\s+/g, ' ').trim().slice(0, 3500) : '';

      const detailHeader = [
        detailTitle,
        detailPrice,
        detailListingNo ? 'İlan No: ' + detailListingNo : '',
        location.href,
        specLines.join(' | '),
        damageText,
        descText,
      ].filter(Boolean).join('\\n');

      bodySnapshot = (detailHeader + '\\n' + bodyTextFull).slice(0, 65000);
      if (detailPrice || /(\\d{1,3}(?:[.,]\\d{3})+|\\d{6,8})\\s*(?:TL|₺)/i.test(bodySnapshot)) {
        finalCount = Math.max(finalCount, 1);
      }
    }

    return {
      platform,
      pageUrl: location.href,
      listingNo: detailListingNo,
      isDetailPage,
      cloudflareBlocked: false,
      soldRemoved: false,
      extractedCount: finalCount,
      nextPageUrl: detectNextPageUrl(platform),
      rawBulkText: bodySnapshot,
    };
  }

  function extractElectronicsFromSahibinden(cityFallback) {
    const out = [];
    const seen = new Set();
    const isInstallmentText = (s) => /taksit|ayl[iı]k|\\bx\\s*\\d{1,2}\\b|kapora|pe[sş]inat|kargo/i.test(s || '');

    document.querySelectorAll('tr.searchResultsItem[data-id], li.searchResultsItem[data-id], div.searchResultsItem[data-id]').forEach((row) => {
      if (row.classList.contains('nativeAd') || row.classList.contains('searchResultsPromoSuper')) return;
      const rowText = (row.innerText || '').replace(/\\s+/g, ' ').trim();
      if (isSoldText(rowText)) return;
      const id = row.getAttribute('data-id') || '';
      const link = row.querySelector('a.classifiedTitle, a[href*="/ilan/"]');
      if (!link) return;
      const href = (link.href || '').split('?')[0];

      // Strictly read price ONLY from the dedicated Sahibinden price column (never full rowText!)
      const priceEl = row.querySelector('td.searchResultsPriceValue, .searchResultsPriceValue, .classified-price-wrapper');
      if (!priceEl) return;
      const rawPriceCell = (priceEl.innerText || '').replace(/\\s+/g, ' ').trim();
      if (!rawPriceCell || isInstallmentText(rawPriceCell)) return;
      const pm = rawPriceCell.match(/(\\d{1,3}(?:[.,]\\d{3})+|\\d{4,6})\\s*(?:TL|₺)/i);
      if (!pm) return;
      const priceText = pm[0];

      const locEl = row.querySelector('td.searchResultsLocationValue, .searchResultsLocationValue');
      const dateEl = row.querySelector('td.searchResultsDateValue, .searchResultsDateValue');
      const titleRaw = (link.innerText || '').replace(/\\s+/g, ' ').trim();
      if (!titleRaw || titleRaw.length < 4) return;
      const locText = locEl ? locEl.innerText.replace(/\\s+/g, ' ').trim() : (cityFallback || '');
      const dateText = dateEl ? dateEl.innerText.replace(/\\s+/g, ' ').trim() : 'Bugün';

      const line = [
        titleRaw,
        priceText,
        locText,
        dateText,
        id ? 'İlan No: ' + id : '',
        href,
        'PV:1',
      ].filter(Boolean).join(' | ');
      const key = id || href;
      if (key && !seen.has(key)) {
        seen.add(key);
        out.push(line);
      }
    });
    const bodyNorm = ((document.title || '') + ' ' + ((document.body && document.body.innerText) || '').slice(0, 900)).toLocaleLowerCase('tr-TR');
    const pageNotFound = /aradığınız sayfa bulunamadı|aradiginiz sayfa bulunamadi|sayfa bulunamadı|sayfa bulunamadi|404 not found|geçersiz kategori/.test(bodyNorm);
    return {
      domain: 'electronics',
      platform: 'sahibinden',
      cityFallback: cityFallback || '',
      priceVerified: true,
      pageUrl: location.href,
      cloudflareBlocked: isCloudflareOrBotWall(),
      pageNotFound,
      extractedCount: out.length,
      nextPageUrl: detectNextPageUrl('sahibinden'),
      rawBulkText: out.join('\\n'),
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'EGEOTO_EXTRACT_ELECTRONICS') {
      const run = async () => {
        if (!isCloudflareOrBotWall() && msg.autoScroll) {
          await scrollPageForMoreCards();
        }
        sendResponse(extractElectronicsFromSahibinden(msg.city || ''));
      };
      run();
      return true;
    }
    if (msg && msg.type === 'EGEOTO_EXTRACT_PAGE') {
      const run = async () => {
        if (!isCloudflareOrBotWall()) {
          if (detectPlatform() === 'arabam') {
            await ensureArabamFiltersIfNeeded();
          }
          if (msg.autoScroll) {
            await scrollPageForMoreCards();
          }
        }
        sendResponse(extractFromPage());
      };
      run();
      return true;
    }
  });

  // Auto-push when user browses Sahibinden/Arabam pages (including SPA route transitions)
  let lastAutoPushedHref = '';
  function tryAutoPush(attempt) {
    const payload = extractFromPage();
    if (payload.cloudflareBlocked) {
      if (attempt < 2) setTimeout(() => tryAutoPush(attempt + 1), 5000);
      return;
    }
    if (payload.soldRemoved) {
      lastAutoPushedHref = location.href;
      chrome.runtime.sendMessage({
        type: 'EGEOTO_REMOVE_SOLD',
        payload: {
          action: 'remove-sold',
          platform: payload.platform,
          pageUrl: payload.pageUrl,
          listingNo: payload.listingNo,
        },
      });
      return;
    }
    if (payload.extractedCount >= 1 || payload.isDetailPage) {
      lastAutoPushedHref = location.href;
      chrome.runtime.sendMessage({ type: 'EGEOTO_PUSH_PAYLOAD', payload });
    }
  }
  setTimeout(() => tryAutoPush(0), 2600);
  setInterval(() => {
    if (location.href !== lastAutoPushedHref) {
      lastAutoPushedHref = location.href;
      setTimeout(() => tryAutoPush(0), 2400);
    }
  }, 2200);
})();
`;

  const appBridgeJs = `(() => {
  if (window.__egeOtoAppBridgeLoaded) return;
  window.__egeOtoAppBridgeLoaded = true;

  function isTargetAppFrame() {
    return Boolean(document.querySelector('[data-egeoto-app="true"]'));
  }

  async function flushPendingQueue() {
    if (!isTargetAppFrame()) return;
    const state = await chrome.storage.local.get(['pendingQueue']);
    const queue = Array.isArray(state.pendingQueue) ? state.pendingQueue : [];
    if (queue.length === 0) return;

    const item = queue[0];
    const source = item.payload && item.payload.action === 'remove-sold'
      ? 'egeoto-opera-remove-sold'
      : 'egeoto-opera-bridge';

    window.postMessage({
      source,
      queueId: item.queueId,
      bridgeToken: item.bridgeToken,
      payload: item.payload,
    }, '*');
  }

  window.addEventListener('message', async (event) => {
    if (event.source !== window || !event.data) return;

    if (event.data.source === 'egeoto-ping-bridge' && isTargetAppFrame()) {
      window.postMessage({ source: 'egeoto-bridge-pong', version: '1.9.0' }, '*');
      return;
    }

    if (event.data.source === 'egeoto-electronics-scan-start' && isTargetAppFrame()) {
      chrome.runtime.sendMessage({
        type: 'EGEOTO_ELECTRONICS_CRAWL',
        mode: event.data.mode || 'all',
      });
      return;
    }

    if (event.data.source === 'egeoto-opera-inspect-start' && isTargetAppFrame()) {
      chrome.runtime.sendMessage({
        type: 'EGEOTO_INSPECT_UNINSPECTED',
        targets: Array.isArray(event.data.listings) ? event.data.listings : [],
      });
      return;
    }

    if (event.data.source === 'egeoto-opera-compare-peers' && isTargetAppFrame()) {
      chrome.runtime.sendMessage({
        type: 'EGEOTO_COMPARE_PEERS',
        urls: Array.isArray(event.data.urls) ? event.data.urls : [],
        modelLabel: event.data.modelLabel || 'Araç',
      });
      return;
    }

    if (event.data.source === 'egeoto-app-ack' && event.data.queueId) {
      const state = await chrome.storage.local.get(['pendingQueue']);
      const queue = Array.isArray(state.pendingQueue) ? state.pendingQueue : [];
      const remaining = queue.filter((q) => q.queueId !== event.data.queueId);
      await chrome.storage.local.set({
        pendingQueue: remaining,
        lastSyncAt: new Date().toISOString(),
        lastSyncCount: event.data.importedCount || 0,
        lastSyncNote: event.data.error
          ? 'Aktarım hatası: ' + event.data.error
          : event.data.removedSold
            ? 'Satılan/kaldırılan ilan Radardan silindi.'
            : (event.data.importedCount || 0) + ' ilan Özgünerdey Business\\'a aktarıldı' + (remaining.length > 0 ? ' (Kuyruk: ' + remaining.length + ' sayfa bekliyor)' : '.'),
      });
      if (remaining.length > 0) setTimeout(flushPendingQueue, 250);
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'EGEOTO_FLUSH_QUEUE') {
      flushPendingQueue();
    }
    if (msg && msg.type === 'EGEOTO_INSPECT_PROGRESS' && isTargetAppFrame()) {
      window.postMessage({ source: 'egeoto-opera-inspect-progress', message: msg.message }, '*');
    }
    if (msg && msg.type === 'EGEOTO_GET_UNINSPECTED_FROM_APP' && isTargetAppFrame()) {
      const reqId = 'req-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
      let done = false;
      const onReply = (ev) => {
        if (ev.source === window && ev.data && ev.data.source === 'egeoto-uninspected-list' && ev.data.requestId === reqId) {
          done = true;
          window.removeEventListener('message', onReply);
          sendResponse({ listings: ev.data.listings || [] });
        }
      };
      window.addEventListener('message', onReply);
      window.postMessage({ source: 'egeoto-request-uninspected', requestId: reqId }, '*');
      setTimeout(() => {
        if (!done) {
          window.removeEventListener('message', onReply);
          sendResponse({ listings: [] });
        }
      }, 1500);
      return true;
    }
  });

  setInterval(flushPendingQueue, 2000);
  setTimeout(flushPendingQueue, 1000);
})();
`;

  const letgoContentJs = `(() => {
  if (window.__ozgunerdeyLetgoInjected) return;
  window.__ozgunerdeyLetgoInjected = true;

  function normTr(str) {
    return String(str || '')
      .toLocaleLowerCase('tr-TR')
      .replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's')
      .replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c')
      .replace(/[^a-z0-9\\s]/g, ' ')
      .replace(/\\s+/g, ' ')
      .trim();
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function isVisible(el) {
    if (!el) return false;
    const st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 8 && r.height > 8;
  }

  function setNativeValue(inputEl, val) {
    if (!inputEl) return;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(inputEl, String(val));
    else inputEl.value = String(val);
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // Aggressive pop-up / cookie / app-banner / modal dismisser for Letgo
  function dismissLetgoPopups() {
    let closed = 0;
    try {
      // 1) Cookie consent buttons (OneTrust, Didomi, Turkish labels)
      const cookieSelectors = [
        '#onetrust-accept-btn-handler',
        '#didomi-notice-agree-button',
        'button[id*="accept" i]',
        'button[id*="cookie" i]',
      ];
      for (const sel of cookieSelectors) {
        const btn = document.querySelector(sel);
        if (btn && isVisible(btn)) { btn.click(); closed++; }
      }

      // 2) Common close buttons on popups/dialogs/banners
      const closeSelectors = [
        '[data-aut-id*="close" i]',
        '[data-testid*="close" i]',
        'button[aria-label*="kapat" i]',
        'button[aria-label*="close" i]',
        'button[aria-label*="dismiss" i]',
        '[role="dialog"] button[aria-label]',
        'div[class*="modal" i] button[class*="close" i]',
        'div[class*="popup" i] button[class*="close" i]',
        'div[class*="banner" i] button[class*="close" i]',
      ];
      for (const sel of closeSelectors) {
        document.querySelectorAll(sel).forEach((btn) => {
          if (!isVisible(btn)) return;
          const lbl = normTr(btn.getAttribute('aria-label') || btn.innerText || '');
          if (lbl.includes('kapat') || lbl.includes('close') || lbl.includes('dismiss') || lbl === 'x' || lbl === '') {
            btn.click();
            closed++;
          }
        });
      }

      // 3) Text-based buttons inside dialogs/overlays ("Kabul Et", "Şimdi değil", "Devam et", "Anladım", "Kapat")
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [class*="modal" i], [class*="overlay" i], [class*="popup" i], [class*="cookie" i], [class*="consent" i]'));
      for (const dlg of dialogs) {
        if (!isVisible(dlg)) continue;
        dlg.querySelectorAll('button, a[role="button"]').forEach((btn) => {
          if (!isVisible(btn)) return;
          const t = normTr(btn.innerText || btn.textContent || '');
          if (/^(tumunu kabul et|kabul et|kapat|simdi degil|daha sonra|hayir tesekkurler|anladim|vazgec|webde devam et|tarayicida devam et)$/.test(t)) {
            btn.click();
            closed++;
          }
        });
      }

      // 4) Escape key fallback for stubborn modals
      if (document.querySelector('[role="dialog"]')) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
      }
    } catch {}
    return closed;
  }

  // Keep watching for late-appearing Letgo popups while page is active
  const obs = new MutationObserver(() => { dismissLetgoPopups(); });
  try { obs.observe(document.documentElement, { childList: true, subtree: true }); } catch {}
  setInterval(dismissLetgoPopups, 1500);
  setTimeout(dismissLetgoPopups, 400);

  // Step 1: Select CITY first ("İzmir" or "Didim")
  async function selectLetgoCity(targetCity) {
    const cityNorm = normTr(targetCity);
    dismissLetgoPopups();
    await sleep(600);

    // Find location selector input or button
    const locInput =
      document.querySelector('[data-aut-id="location-input"], input[placeholder*="Konum" i], input[placeholder*="Şehir" i], input[placeholder*="İl" i], input[aria-label*="konum" i]') ||
      null;
    const locTrigger =
      locInput ||
      document.querySelector('[data-aut-id="location-selector"], button[aria-label*="konum" i], [class*="location" i] button, [class*="Location" i]');

    if (!locTrigger) return false;
    locTrigger.click();
    await sleep(700);
    dismissLetgoPopups();

    const activeInput =
      document.querySelector('input[placeholder*="Konum" i], input[placeholder*="Şehir" i], input[placeholder*="İl" i], [data-aut-id="location-input"]') ||
      (locInput && isVisible(locInput) ? locInput : null);

    if (activeInput) {
      activeInput.focus();
      setNativeValue(activeInput, targetCity);
      await sleep(1200);
    }

    // Pick matching option from dropdown
    const options = Array.from(document.querySelectorAll('[role="option"], [data-aut-id*="location-item"], li, div[class*="suggestion" i], button'));
    for (const opt of options) {
      if (!isVisible(opt)) continue;
      const t = normTr(opt.innerText || opt.textContent || '');
      if (t.length > 0 && t.length <= 60 && (t === cityNorm || t.startsWith(cityNorm + ' ') || t.includes(cityNorm + ', aydin') || t.includes('aydin ' + cityNorm))) {
        opt.click();
        await sleep(1600);
        dismissLetgoPopups();
        return true;
      }
    }
    return false;
  }

  // Step 2: AFTER city is chosen, search for category/query
  async function selectLetgoQuery(queryText) {
    dismissLetgoPopups();
    await sleep(500);
    const searchInput = document.querySelector(
      '[data-aut-id="searchBox"] input, input[type="search"], input[placeholder*="Ara" i], input[placeholder*="Arama" i], input[placeholder*="Ne arıyorsun" i]'
    );
    if (!searchInput || !isVisible(searchInput)) return false;

    searchInput.focus();
    setNativeValue(searchInput, queryText);
    await sleep(350);
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }));
    searchInput.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', keyCode: 13, bubbles: true }));

    const form = searchInput.closest('form');
    const submitBtn = form ? form.querySelector('button[type="submit"]') : document.querySelector('[data-aut-id="btnSearch"]');
    if (submitBtn && isVisible(submitBtn)) submitBtn.click();

    await sleep(2400);
    dismissLetgoPopups();
    return true;
  }

  // Step 3: Sort by Newest / En Yeni if available
  async function trySortNewest() {
    dismissLetgoPopups();
    const buttons = Array.from(document.querySelectorAll('button, [role="button"], select'));
    for (const el of buttons) {
      if (!isVisible(el)) continue;
      const t = normTr(el.innerText || el.textContent || el.getAttribute('aria-label') || '');
      if (el.tagName === 'SELECT' && /sirala|sort/.test(normTr(el.name + ' ' + el.id + ' ' + el.getAttribute('aria-label')))) {
        const opt = Array.from(el.options).find((o) => /yeni|tarih|newest/.test(normTr(o.text)));
        if (opt) { el.value = opt.value; el.dispatchEvent(new Event('change', { bubbles: true })); await sleep(1500); return true; }
      }
      if (/sirala|onerilen/.test(t) && t.length < 30) {
        el.click();
        await sleep(500);
        const newestOpt = Array.from(document.querySelectorAll('[role="option"], li, button, a')).find((o) =>
          isVisible(o) && /en yeni|yayin tarihi|tarihe gore/.test(normTr(o.innerText || o.textContent || ''))
        );
        if (newestOpt) { newestOpt.click(); await sleep(1600); return true; }
      }
    }
    return false;
  }

  function countDistinctItemLinks(el) {
    if (!el || !el.querySelectorAll) return 0;
    const set = new Set();
    el.querySelectorAll('a[href*="/item/"]').forEach((a) => {
      const h = (a.href || '').split('?')[0];
      if (h && h.includes('/item/')) set.add(h);
    });
    return set.size;
  }

  function extractLetgoCards(targetCity, targetCategory) {
    dismissLetgoPopups();
    const out = [];
    const seen = new Set();
    const isBadPriceText = (s) => /taksit|ayl[iı]k|\\bx\\s*\\d{1,2}\\b|kapora|pe[sş]inat|kargo/i.test(s || '');

    const cards = Array.from(document.querySelectorAll('a[href*="/item/"], [data-aut-id="itemBox"] a, li[data-aut-id="itemBox"] a'));
    for (const link of cards) {
      const href = (link.href || '').split('?')[0];
      if (!href || !href.includes('/item/') || seen.has(href)) continue;

      // Single-card boundary guard: NEVER walk up into a container holding >1 distinct item link!
      let box = link;
      let cur = link;
      for (let i = 0; i < 4 && cur && cur !== document.body; i++) {
        if (countDistinctItemLinks(cur) > 1) break;
        box = cur;
        const priceInside = box.querySelector('[data-aut-id="itemPrice"], [class*="price" i]');
        if (priceInside && /(\\d{1,3}(?:[.,]\\d{3})+|\\d{4,6})\\s*(?:TL|₺)/i.test(priceInside.innerText || '')) break;
        cur = cur.parentElement;
      }

      // Guard again: skip multi-item wrappers or "Zirve İlanlar / Tümünü Gör" carousel headers
      if (countDistinctItemLinks(box) > 1) continue;
      const boxNorm = normTr(box.innerText || '');
      if (/zirve ilanlar|tumunu gor/.test(boxNorm)) continue;

      // Prefer exact price element inside this isolated card
      const priceNode = box.querySelector('[data-aut-id="itemPrice"], [data-testid*="price" i], [class*="price" i]');
      let priceText = '';
      let verifiedPrice = false;
      if (priceNode) {
        const pt = (priceNode.innerText || '').replace(/\\s+/g, ' ').trim();
        if (pt && !isBadPriceText(pt)) {
          const npm = pt.match(/(\\d{1,3}(?:[.,]\\d{3})+|\\d{4,6})\\s*(?:TL|₺)/i);
          if (npm) {
            priceText = npm[0];
            verifiedPrice = true;
          }
        }
      }
      if (!priceText) {
        const txt = (box.innerText || link.innerText || '').replace(/\\s+/g, ' ').trim();
        if (!isBadPriceText(txt)) {
          const pm = txt.match(/(\\d{1,3}(?:[.,]\\d{3})+|\\d{4,6})\\s*(?:TL|₺)/i);
          if (pm) priceText = pm[0];
        }
      }
      if (!priceText) continue;

      const titleNode = box.querySelector('[data-aut-id="itemTitle"], h2, h3, [class*="title" i]');
      const titleText = (titleNode ? titleNode.innerText : (box.innerText || '').replace(priceText, ''))
        .replace(/(?:Öne Çıkan|Elden Al,\\s*Kartla Öde|Plus Platinum|Zirve İlanlar|Tümünü Gör)/gi, ' ')
        .replace(/\\s+/g, ' ')
        .trim()
        .slice(0, 120);
      if (!titleText || titleText.length < 4) continue;

      const idMatch = href.match(/(\\d{7,12})(?:$|[?#])/);
      const id = idMatch ? idMatch[1] : '';
      const rawLines = (box.innerText || '').split(/\\n+/).map((s) => s.trim()).filter(Boolean);
      const cardLocLine = rawLines.length >= 3
        ? rawLines.slice().reverse().find((s) => !/TL|₺|bug[uü]n|d[uü]n|g[uü]n\\s*[oö]nce|elden al|kartla|[oö]ne [cç][iı]kan|platinum/i.test(s) && s.length >= 3 && s.length <= 40)
        : '';
      seen.add(href);
      const parts = [
        titleText,
        priceText,
        cardLocLine || targetCity || 'İzmir',
        'Bugün',
        id ? 'İlan No: ' + id : '',
        href,
      ];
      if (verifiedPrice) parts.push('PV:1');
      out.push(parts.filter(Boolean).join(' | '));
    }

    const lgBodyNorm = ((document.title || '') + ' ' + ((document.body && document.body.innerText) || '').slice(0, 700)).toLocaleLowerCase('tr-TR');
    const pageNotFound = /sayfa bulunamadı|sayfa bulunamadi|aradığınız sayfa|404/.test(lgBodyNorm);

    return {
      domain: 'electronics',
      platform: 'letgo',
      categoryHint: targetCategory || 'auto',
      cityFallback: targetCity || 'İzmir',
      priceVerified: out.length > 0 && out.every((l) => l.includes('| PV:1')),
      pageUrl: location.href,
      pageNotFound,
      extractedCount: out.length,
      rawBulkText: out.join('\\n'),
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'EGEOTO_LETGO_SEQUENCE') {
      const run = async () => {
        dismissLetgoPopups();
        await sleep(900);
        // 1) Location cookie is already set by background.js (İzmir=35 / Didim=9).
        //    Only click location picker if Didim needs district narrowing or cookie is missing.
        const cookieHasLoc = /location=/.test(document.cookie || '');
        if (!cookieHasLoc || normTr(msg.city || '') === 'didim') {
          await selectLetgoCity(msg.city || 'İzmir');
        }
        // 2) Only search query if we did NOT open a verified direct category URL
        if (!msg.isCategoryUrl && msg.query) {
          await selectLetgoQuery(msg.query);
        }
        // 3) Sort by newest
        await trySortNewest();
        // 4) Scroll + click "Daha Fazla Yükle" up to 3 times to gather fresh listings
        for (let i = 0; i < 3; i++) {
          dismissLetgoPopups();
          window.scrollTo(0, document.body.scrollHeight);
          await sleep(750);
          const loadMore = Array.from(document.querySelectorAll('button')).find((b) =>
            isVisible(b) && /daha fazla yukle/.test(normTr(b.innerText || b.textContent || ''))
          );
          if (loadMore) {
            loadMore.click();
            await sleep(1400);
          } else {
            break;
          }
        }
        window.scrollTo(0, 0);
        await sleep(450);
        sendResponse(extractLetgoCards(msg.city || 'İzmir', msg.category || 'auto'));
      };
      run();
      return true;
    }
    if (msg && msg.type === 'EGEOTO_EXTRACT_LETGO_CURRENT') {
      const run = async () => {
        dismissLetgoPopups();
        for (let i = 0; i < 3; i++) {
          window.scrollBy(0, Math.max(800, window.innerHeight * 0.85));
          await sleep(500);
        }
        window.scrollTo(0, 0);
        const cityGuess = /didim/i.test(location.href + ' ' + document.body.innerText.slice(0, 1200)) ? 'Didim' : 'İzmir';
        sendResponse(extractLetgoCards(cityGuess, 'auto'));
      };
      run();
      return true;
    }
  });
})();
`;

  const backgroundJs = `const CONFIG = {
  appOrigin: ${JSON.stringify(cleanOrigin)},
  bridgeToken: ${JSON.stringify(bridgeToken)},
  minPrice: ${crawlPlan.minPrice},
  maxPrice: ${crawlPlan.maxPrice},
  targetGroups: ${JSON.stringify(crawlPlan.targetGroups, null, 2)},
  benchmarkGroups: ${JSON.stringify(crawlPlan.benchmarkGroups, null, 2)},
  patrolStarts: ${JSON.stringify(crawlPlan.patrolStarts, null, 2)},
  electronicsPlan: ${JSON.stringify(electronicsPlan, null, 2)}
};

async function queueForOpenAppTabs(payload) {
  const queueId = 'q-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
  const state = await chrome.storage.local.get(['pendingQueue']);
  const queue = Array.isArray(state.pendingQueue) ? state.pendingQueue : [];
  const nextQueue = [...queue, { queueId, bridgeToken: CONFIG.bridgeToken, payload }].slice(-80);
  await chrome.storage.local.set({ pendingQueue: nextQueue });

  const tabs = await chrome.tabs.query({
    url: [
      'https://*.run.app/*',
      'https://*.web.app/*',
      'https://*.firebaseapp.com/*',
      'https://*.vercel.app/*',
      'https://*.onrender.com/*',
      'http://localhost:*/*',
      CONFIG.appOrigin + '/*',
    ],
  });
  for (const t of tabs) {
    if (t.id) chrome.tabs.sendMessage(t.id, { type: 'EGEOTO_FLUSH_QUEUE' }).catch(() => {});
  }
  return { queueId, appTabsFound: tabs.length };
}

async function pushToRadar(payload) {
  if (!payload || payload.cloudflareBlocked) {
    await chrome.storage.local.set({
      lastSyncAt: new Date().toISOString(),
      lastSyncNote: 'Site bot doğrulaması (Cloudflare) açık; doğrulama geçilince otomatik aktarılacak.',
    });
    return { importedCount: 0, blocked: true };
  }

  const isRemoveSold = payload.action === 'remove-sold' || payload.soldRemoved === true;
  const bodyPayload = isRemoveSold
    ? { action: 'remove-sold', platform: payload.platform, pageUrl: payload.pageUrl, listingNo: payload.listingNo }
    : payload;

  if (!isRemoveSold && (!payload.rawBulkText || payload.rawBulkText.trim().length < 20)) {
    return { importedCount: 0 };
  }

  // 1) Direct fetch
  try {
    const res = await fetch(CONFIG.appOrigin + '/api/ingest/browser-push', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + CONFIG.bridgeToken
      },
      body: JSON.stringify(bodyPayload)
    });
    const rawText = await res.text();
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const data = JSON.parse(rawText);
      await chrome.storage.local.set({
        lastSyncAt: new Date().toISOString(),
        lastSyncCount: data.importedCount || 0,
        lastSyncNote: isRemoveSold
          ? 'Satılan ilan Radardan kaldırıldı.'
          : (data.importedCount || 0) + ' ilan doğrudan Özgünerdey Business\\'a aktarıldı.',
      });
      return data;
    }
  } catch {}

  // 2) IAP-bypass relay via open Özgünerdey Business tab
  const { appTabsFound } = await queueForOpenAppTabs(bodyPayload);
  await chrome.storage.local.set({
    lastSyncAt: new Date().toISOString(),
    lastSyncNote: isRemoveSold
      ? 'Satılan ilan listeden kaldırılıyor...'
      : appTabsFound > 0
        ? (payload.extractedCount || 'Sayfadaki') + ' ilan açık Özgünerdey Business sekmesine iletiliyor...'
        : 'Veri kuyruğa alındı. Aktarım için Opera’da Özgünerdey Business sekmesini açın.',
  });
  return { queued: true, extractedCount: payload.extractedCount || 0 };
}

function waitForTabComplete(tabId, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      setTimeout(resolve, 2600);
    };
    const onUpdated = (updatedId, info) => {
      if (updatedId === tabId && info.status === 'complete') done();
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
    setTimeout(done, timeoutMs || 14000);
  });
}

async function sendMessageWithInject(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    return await chrome.tabs.sendMessage(tabId, message);
  }
}

function buildNextPageFallback(currentUrl, platform, stepSize) {
  try {
    const u = new URL(currentUrl);
    if (platform === 'sahibinden') {
      const cur = parseInt(u.searchParams.get('pagingOffset') || '0', 10);
      u.searchParams.set('pagingOffset', String(cur + (stepSize || 50)));
      return u.toString();
    }
    if (platform === 'arabam') {
      const cur = parseInt(u.searchParams.get('page') || '1', 10);
      u.searchParams.set('page', String(cur + 1));
      return u.toString();
    }
  } catch {}
  return '';
}

async function scanOpenPortalTabs() {
  const tabs = await chrome.tabs.query({
    url: [
      'https://www.sahibinden.com/*',
      'https://www.arabam.com/*',
    ],
  });
  let totalExtracted = 0;
  let scanned = 0;
  for (const t of tabs) {
    if (!t.id) continue;
    try {
      const payload = await sendMessageWithInject(t.id, { type: 'EGEOTO_EXTRACT_PAGE', autoScroll: true });
      scanned++;
      if (payload && payload.soldRemoved) {
        await pushToRadar(payload);
      } else if (payload && !payload.cloudflareBlocked && (payload.extractedCount > 0 || (payload.rawBulkText && payload.rawBulkText.length > 200))) {
        totalExtracted += payload.extractedCount || 0;
        await pushToRadar(payload);
      }
    } catch {}
  }
  await chrome.storage.local.set({
    lastSyncAt: new Date().toISOString(),
    lastSyncNote: scanned > 0
      ? scanned + ' açık sekme tarandı (' + totalExtracted + ' kart bulundu) ve Radara aktarıldı.'
      : 'Açık Sahibinden veya Arabam.com sekmesi bulunamadı.',
  });
  return { scanned, totalExtracted };
}

async function runDeepCrawl(mode) {
  const groups = mode === 'benchmark' ? CONFIG.benchmarkGroups : CONFIG.targetGroups;
  const poolRole = mode === 'benchmark' ? 'benchmark' : 'target';
  const labelPrefix = mode === 'benchmark' ? 'Muadil havuzu' : 'Derin tarama';

  let totalCards = 0;
  let pagesVisited = 0;
  let tab = null;

  try {
    tab = await chrome.tabs.create({ url: 'about:blank', active: false });

    for (const grp of groups) {
      for (const startUrl of grp.startUrls) {
        let currentUrl = startUrl;
        const visitedUrls = new Set();

        for (let pageIdx = 0; pageIdx < grp.maxPagesPerStart; pageIdx++) {
          if (!currentUrl || visitedUrls.has(currentUrl)) break;
          visitedUrls.add(currentUrl);
          pagesVisited++;

          await chrome.storage.local.set({
            lastSyncNote: labelPrefix + ': ' + grp.platform + ' sayfa ' + (pageIdx + 1) + ' taranıyor (' + totalCards + ' kart)...',
          });

          await chrome.tabs.update(tab.id, { url: currentUrl });
          await waitForTabComplete(tab.id, 15000);

          const extracted = await sendMessageWithInject(tab.id, {
            type: 'EGEOTO_EXTRACT_PAGE',
            autoScroll: true,
          });

          if (!extracted || extracted.cloudflareBlocked) {
            break;
          }

          if (extracted.extractedCount > 0 || (extracted.rawBulkText && extracted.rawBulkText.length > 200)) {
            extracted.poolRole = poolRole;
            await pushToRadar(extracted);
            totalCards += extracted.extractedCount || 0;
          }

          if ((extracted.extractedCount || 0) < 10) break;

          const nextUrl = extracted.nextPageUrl || buildNextPageFallback(currentUrl, grp.platform, grp.stepSize);
          if (!nextUrl || visitedUrls.has(nextUrl)) break;
          currentUrl = nextUrl;
          await new Promise((r) => setTimeout(r, 1000));
        }
      }
    }
  } finally {
    if (tab && tab.id) {
      chrome.tabs.remove(tab.id).catch(() => {});
    }
  }

  await chrome.storage.local.set({
    lastSyncAt: new Date().toISOString(),
    lastSyncNote: pagesVisited + ' sayfa tarandı, toplam ' + totalCards + ' araç Radara aktarıldı.',
  });
  return { pagesVisited, totalCards };
}

async function runPatrolCycle() {
  let tab = null;
  try {
    tab = await chrome.tabs.create({ url: 'about:blank', active: false });
    for (const url of CONFIG.patrolStarts) {
      await chrome.tabs.update(tab.id, { url });
      await waitForTabComplete(tab.id, 14000);
      const extracted = await sendMessageWithInject(tab.id, { type: 'EGEOTO_EXTRACT_PAGE', autoScroll: true });
      if (extracted && !extracted.cloudflareBlocked && (extracted.extractedCount > 0 || extracted.soldRemoved)) {
        extracted.poolRole = 'target';
        await pushToRadar(extracted);
      }
    }
  } finally {
    if (tab && tab.id) chrome.tabs.remove(tab.id).catch(() => {});
  }
}

const APP_TAB_PATTERNS = [
  'https://*.run.app/*',
  'https://*.onrender.com/*',
  'https://*.web.app/*',
  'https://*.firebaseapp.com/*',
  'https://*.vercel.app/*',
  'http://localhost:*/*',
  CONFIG.appOrigin + '/*',
];

async function broadcastInspectProgress(message) {
  await chrome.storage.local.set({
    lastSyncAt: new Date().toISOString(),
    lastSyncNote: message,
  });
  const tabs = await chrome.tabs.query({ url: APP_TAB_PATTERNS });
  for (const t of tabs) {
    if (t.id) {
      chrome.tabs.sendMessage(t.id, { type: 'EGEOTO_INSPECT_PROGRESS', message }).catch(() => {});
    }
  }
}

async function fetchUninspectedTargets() {
  // 1) Try server endpoint directly
  try {
    const res = await fetch(CONFIG.appOrigin + '/api/bridge/uninspected', {
      method: 'GET',
      credentials: 'include',
      headers: {
        'Authorization': 'Bearer ' + CONFIG.bridgeToken
      }
    });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const data = await res.json();
      if (Array.isArray(data.listings) && data.listings.length > 0) {
        return data.listings;
      }
    }
  } catch {}

  // 2) Fallback: ask open Özgünerdey Business tab (works seamlessly even behind IAP)
  const tabs = await chrome.tabs.query({ url: APP_TAB_PATTERNS });
  for (const t of tabs) {
    if (!t.id) continue;
    try {
      const res = await chrome.tabs.sendMessage(t.id, { type: 'EGEOTO_GET_UNINSPECTED_FROM_APP' });
      if (res && Array.isArray(res.listings) && res.listings.length > 0) {
        return res.listings;
      }
    } catch {}
  }
  return [];
}

async function runBatchDetailInspection(providedTargets) {
  const targets = (Array.isArray(providedTargets) && providedTargets.length > 0)
    ? providedTargets
    : await fetchUninspectedTargets();

  if (!targets || targets.length === 0) {
    const msg = 'Denetlenecek yeni ilan bulunamadı (tümü Denetlendi veya önce tarama yapın).';
    await broadcastInspectProgress(msg);
    return { total: 0, inspected: 0, removedSold: 0 };
  }

  const queue = targets.slice(0, 60);
  let inspected = 0;
  let removedSold = 0;
  let blocked = 0;
  let tab = null;

  try {
    tab = await chrome.tabs.create({ url: 'about:blank', active: false });
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      if (!item || !item.sourceUrl) continue;

      await broadcastInspectProgress(
        'İç detay denetleniyor (' + (i + 1) + '/' + queue.length + '): ' + (item.title || item.listingNo || 'İlan').slice(0, 42)
      );

      await chrome.tabs.update(tab.id, { url: item.sourceUrl });
      await waitForTabComplete(tab.id, 15000);

      try {
        const extracted = await sendMessageWithInject(tab.id, {
          type: 'EGEOTO_EXTRACT_PAGE',
          autoScroll: true,
        });

        if (!extracted || extracted.cloudflareBlocked) {
          blocked++;
          continue;
        }

        if (extracted.soldRemoved) {
          removedSold++;
          await pushToRadar(extracted);
        } else if (extracted.rawBulkText && extracted.rawBulkText.length > 80) {
          extracted.isDetailPage = true;
          extracted.poolRole = 'target';
          if (item.listingNo && !extracted.listingNo) extracted.listingNo = item.listingNo;
          await pushToRadar(extracted);
          inspected++;
        }
      } catch {
        blocked++;
      }

      await new Promise((r) => setTimeout(r, 1100));
    }
  } finally {
    if (tab && tab.id) chrome.tabs.remove(tab.id).catch(() => {});
  }

  const summary =
    'İç denetim tamamlandı: ' +
    inspected +
    ' ilan Denetlendi olarak işaretlendi' +
    (removedSold > 0 ? ', ' + removedSold + ' satılan ilan silindi' : '') +
    (blocked > 0 ? ', ' + blocked + ' ilan doğrulama bekledi.' : '.');
  await broadcastInspectProgress(summary);
  return { total: queue.length, inspected, removedSold, blocked };
}

async function runPeerCompareCrawl(urls, modelLabel) {
  const list = Array.isArray(urls) ? urls.filter(Boolean) : [];
  if (list.length === 0) return { extracted: 0 };
  let extractedTotal = 0;
  let tab = null;
  try {
    tab = await chrome.tabs.create({ url: 'about:blank', active: false });
    for (let i = 0; i < list.length; i++) {
      await broadcastInspectProgress(
        (modelLabel || 'Araç') + ' için en ucuz emsaller taranıyor (' + (i + 1) + '/' + list.length + ')...'
      );
      await chrome.tabs.update(tab.id, { url: list[i] });
      await waitForTabComplete(tab.id, 15000);
      try {
        const extracted = await sendMessageWithInject(tab.id, {
          type: 'EGEOTO_EXTRACT_PAGE',
          autoScroll: true,
        });
        if (extracted && !extracted.cloudflareBlocked && (extracted.extractedCount > 0 || (extracted.rawBulkText && extracted.rawBulkText.length > 200))) {
          extracted.poolRole = 'benchmark';
          await pushToRadar(extracted);
          extractedTotal += extracted.extractedCount || 0;
        }
      } catch {}
    }
  } finally {
    if (tab && tab.id) chrome.tabs.remove(tab.id).catch(() => {});
  }
  await broadcastInspectProgress(
    (modelLabel || 'Araç') + ' emsal testi tamamlandı: ' + extractedTotal + ' en ucuz muadil eklendi ve puanlar güncellendi.'
  );
  return { extracted: extractedTotal };
}

async function setLetgoLocationCookie(job) {
  if (!chrome.cookies || !chrome.cookies.set) return;
  const isDidim = job.city === 'Didim';
  const cityId = job.cityId || (isDidim ? 9 : 35);
  const lat = job.lat || (isDidim ? 37.3679 : 38.4237);
  const lon = job.lon || (isDidim ? 27.2564 : 27.1428);
  const cityName = isDidim ? 'Aydın' : 'İzmir';
  const district = isDidim ? 'Didim' : '';
  const val = ['1', String(cityId), String(lat), String(lon), cityName, 'CITY', '0', String(cityId), cityName, district, '', '1', 'Türkiye'].join('|');
  try {
    await chrome.cookies.set({
      url: 'https://www.letgo.com/',
      domain: '.letgo.com',
      path: '/',
      name: 'location',
      value: val,
      secure: true,
      sameSite: 'lax',
      expirationDate: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30,
    });
  } catch {}
}

async function runElectronicsCrawl(mode) {
  const runSahibinden = mode === 'all' || mode === 'sahibinden';
  const runLetgoIzmir = mode === 'all' || mode === 'letgo-izmir';
  const runLetgoDidim = mode === 'all' || mode === 'letgo-didim';

  let totalCards = 0;
  let sahibindenCards = 0;
  let letgoCards = 0;
  let cloudflareWarned = false;
  let tab = null;

  try {
    // Active visible tab so Opera doesn't throttle Sahibinden/Letgo scripts and user can clear Cloudflare if shown
    tab = await chrome.tabs.create({ url: 'about:blank', active: true });

    // 1) Sahibinden Son 3 Gün — İzmir & Aydın/Didim (iPhone 11+, PS5, Laptop/Bilgisayar)
    if (runSahibinden) {
      for (const job of CONFIG.electronicsPlan.sahibinden) {
        let currentUrl = job.url;
        let usedFallback = false;
        const visited = new Set();
        for (let p = 0; p < (job.maxPages || 6); p++) {
          if (!currentUrl || visited.has(currentUrl)) break;
          visited.add(currentUrl);
          await broadcastInspectProgress('Elektronik: ' + job.label + ' (Sayfa ' + (p + 1) + ')...');
          await chrome.tabs.update(tab.id, { url: currentUrl, active: true });
          await waitForTabComplete(tab.id, 18000);
          await new Promise((r) => setTimeout(r, 1200));
          try {
            let res = await sendMessageWithInject(tab.id, {
              type: 'EGEOTO_EXTRACT_ELECTRONICS',
              city: job.city,
              autoScroll: true,
            });
            // Auto-heal if Sahibinden returned 404 / invalid category slug
            if (res && res.pageNotFound && job.fallbackUrl && !usedFallback) {
              usedFallback = true;
              currentUrl = job.fallbackUrl;
              await broadcastInspectProgress('Kategori adresi yönlendiriliyor: ' + job.label + ' (arama modu)...');
              p--;
              continue;
            }
            // If Cloudflare check appeared, focus tab and wait once so user can pass it
            if (res && res.cloudflareBlocked) {
              cloudflareWarned = true;
              await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
              await broadcastInspectProgress(
                'Sahibinden doğrulaması algılandı (' + job.city + '). Lütfen açık sekmede doğrulamayı geçin (12 sn bekleniyor)...'
              );
              await new Promise((r) => setTimeout(r, 12000));
              res = await sendMessageWithInject(tab.id, {
                type: 'EGEOTO_EXTRACT_ELECTRONICS',
                city: job.city,
                autoScroll: true,
              });
            }
            if (!res || res.cloudflareBlocked) break;
            if (res.extractedCount === 0 && job.fallbackUrl && !usedFallback && p === 0) {
              usedFallback = true;
              currentUrl = job.fallbackUrl;
              p--;
              continue;
            }
            if (res.extractedCount > 0 && res.rawBulkText) {
              res.domain = 'electronics';
              res.cityFallback = job.city;
              res.categoryHint = job.category;
              res.priceVerified = true;
              await pushToRadar(res);
              totalCards += res.extractedCount;
              sahibindenCards += res.extractedCount;
            }
            if ((res.extractedCount || 0) < 10) break;
            const nextUrl = res.nextPageUrl || buildNextPageFallback(currentUrl, 'sahibinden', 50);
            if (!nextUrl || visited.has(nextUrl)) break;
            currentUrl = nextUrl;
          } catch {
            break;
          }
          await new Promise((r) => setTimeout(r, 1000));
        }
      }
    }

    // Helper for Letgo: set exact .letgo.com location cookie FIRST → open verified real category URL → popup-close → sort newest → Daha Fazla Yükle
    const runLetgoJobs = async (jobs, label) => {
      for (const job of jobs) {
        await broadcastInspectProgress(label + ': ' + job.city + ' konumu kilitleniyor → ' + job.category + '...');
        await setLetgoLocationCookie(job);
        await chrome.tabs.update(tab.id, { url: job.url, active: true });
        await waitForTabComplete(tab.id, 18000);
        await new Promise((r) => setTimeout(r, 1600));
        try {
          await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['letgo_content.js'] }).catch(() => {});
          const res = await chrome.tabs.sendMessage(tab.id, {
            type: 'EGEOTO_LETGO_SEQUENCE',
            city: job.city,
            query: job.query,
            category: job.category,
            isCategoryUrl: Boolean(job.isCategoryUrl),
          });
          if (res && res.extractedCount > 0 && res.rawBulkText) {
            res.domain = 'electronics';
            res.platform = 'letgo';
            res.cityFallback = job.city;
            res.categoryHint = job.category;
            await pushToRadar(res);
            totalCards += res.extractedCount;
            letgoCards += res.extractedCount;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 1200));
      }
    };

    // 2) Letgo strictly İzmir separately
    if (runLetgoIzmir) {
      await runLetgoJobs(CONFIG.electronicsPlan.letgoIzmir, 'Letgo İzmir');
    }

    // 3) Letgo strictly Didim separately
    if (runLetgoDidim) {
      await runLetgoJobs(CONFIG.electronicsPlan.letgoDidim, 'Letgo Didim');
    }
  } finally {
    if (tab && tab.id) chrome.tabs.remove(tab.id).catch(() => {});
  }

  const cfNote = cloudflareWarned && sahibindenCards === 0
    ? ' (Sahibinden doğrulama engeli nedeniyle bazı sayfalar atlandı; tekrar deneyip doğrulamayı geçin.)'
    : '';
  await broadcastInspectProgress(
    'Elektronik tarama tamamlandı: ' + sahibindenCards + ' Sahibinden + ' + letgoCards + ' Letgo (toplam ' + totalCards + ') ilan aktarıldı.' + cfNote
  );
  return { totalCards, sahibindenCards, letgoCards };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'EGEOTO_PUSH_PAYLOAD') {
    pushToRadar(msg.payload).then((res) => sendResponse(res));
    return true;
  }
  if (msg && msg.type === 'EGEOTO_REMOVE_SOLD') {
    pushToRadar(msg.payload).then((res) => sendResponse(res));
    return true;
  }
  if (msg && msg.type === 'EGEOTO_SCAN_OPEN_TABS') {
    scanOpenPortalTabs().then((res) => sendResponse(res));
    return true;
  }
  if (msg && msg.type === 'EGEOTO_DEEP_CRAWL') {
    runDeepCrawl(msg.mode || 'target').then((res) => sendResponse(res));
    return true;
  }
  if (msg && msg.type === 'EGEOTO_ELECTRONICS_CRAWL') {
    runElectronicsCrawl(msg.mode || 'all').then((res) => sendResponse(res));
    return true;
  }
  if (msg && msg.type === 'EGEOTO_INSPECT_UNINSPECTED') {
    runBatchDetailInspection(msg.targets).then((res) => sendResponse(res));
    return true;
  }
  if (msg && msg.type === 'EGEOTO_COMPARE_PEERS') {
    runPeerCompareCrawl(msg.urls, msg.modelLabel).then((res) => sendResponse(res));
    return true;
  }
  if (msg && msg.type === 'EGEOTO_EXTRACT_TAB' && msg.tabId) {
    sendMessageWithInject(msg.tabId, { type: 'EGEOTO_EXTRACT_PAGE', autoScroll: true })
      .then((payload) => pushToRadar(payload))
      .then((res) => sendResponse(res))
      .catch((e) => sendResponse({ error: e.message }));
    return true;
  }
  if (msg && msg.type === 'EGEOTO_TOGGLE_AUTOPATROL') {
    const enabled = Boolean(msg.enabled);
    const interval = Math.max(5, Number(msg.intervalMinutes) || 15);
    chrome.storage.local.set({ patrolEnabled: enabled, intervalMinutes: interval }, () => {
      chrome.alarms.clear('egeoto-patrol', () => {
        if (enabled) {
          chrome.alarms.create('egeoto-patrol', { periodInMinutes: interval });
          runPatrolCycle();
        }
        sendResponse({ ok: true, enabled, interval });
      });
    });
    return true;
  }
  if (msg && msg.type === 'EGEOTO_RUN_PATROL_NOW') {
    runPatrolCycle().then(() => sendResponse({ ok: true }));
    return true;
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'egeoto-patrol') {
    runPatrolCycle();
  }
});
`;

  const popupHtml = `<!doctype html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: system-ui, sans-serif; width: 350px; margin: 0; padding: 14px; background: #f8fafc; color: #0f172a; }
    h1 { font-size: 15px; margin: 0 0 6px; }
    p { font-size: 12px; color: #475569; margin: 0 0 10px; line-height: 1.4; }
    button { width: 100%; padding: 9px 12px; border: 0; border-radius: 8px; font-weight: 600; font-size: 12px; cursor: pointer; margin-bottom: 7px; }
    .emerald { background: #047857; color: #fff; }
    .primary { background: #1d4ed8; color: #fff; }
    .indigo { background: #4338ca; color: #fff; }
    .teal { background: #0f766e; color: #fff; }
    .secondary { background: #0f172a; color: #fff; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; margin-bottom: 9px; font-size: 12px; }
    label { display: flex; align-items: center; gap: 8px; font-weight: 600; cursor: pointer; }
    .status { font-size: 11px; color: #0f172a; background: #e2e8f0; border-radius: 6px; padding: 8px; margin-top: 6px; line-height: 1.4; }
  </style>
</head>
<body>
  <h1>Özgünerdey Business Köprüsü v1.9</h1>
  <p>Araçlarda sadece Sahibinden & Arabam.com taranır. Elektronikte (iPhone 11+, PS5, Laptop/PC) doğrulanmış Sahibinden İzmir & Aydın/Didim (Son 3 Gün) ve çerezle konum kilitleyen Letgo (c15001, c15097, c15020) adresleri taranır.</p>
  <div class="card">
    <label>
      <input type="checkbox" id="patrol-toggle" />
      <span>Otonom Opera Gezgini (15 dk’da bir)</span>
    </label>
  </div>
  <button class="emerald" id="scan-all-tabs">Açık Tüm Araç Sekmelerini Tara</button>
  <button class="primary" id="deep-target">Tam Tarama: Otomobil (Ege Hedef)</button>
  <button class="teal" id="inspect-details">Havuzdaki Araçları Tek Tek Denetle</button>
  <button class="indigo" id="deep-benchmark">Tüm Araç Muadillerini Topla (Türkiye)</button>
  <div class="card" style="margin-top:8px;">
    <div style="font-weight:700;margin-bottom:6px;">Al-Sat Elektronik Radar (İzmir & Didim)</div>
    <button class="primary" id="elec-all">Tek Tuşla Tara (Sahibinden 3G + Letgo)</button>
    <button class="emerald" id="elec-sahibinden">Sahibinden: İzmir + Didim (iPhone·PS5·Laptop)</button>
    <button class="teal" id="elec-letgo-izmir">Letgo: Sadece İzmir (iPhone·PS5·Laptop)</button>
    <button class="indigo" id="elec-letgo-didim">Letgo: Sadece Didim (iPhone·PS5·Laptop)</button>
  </div>
  <button class="secondary" id="sync-tab">Sadece Aktif Sekmeyi Aktar</button>
  <div class="status" id="status-text">Hazır — Doğrulanmış adreslerle v1.9 taramaya hazır.</div>
  <script src="popup.js"></script>
</body>
</html>
`;

  const popupJs = `const toggle = document.getElementById('patrol-toggle');
const statusEl = document.getElementById('status-text');

chrome.storage.local.get(['patrolEnabled', 'lastSyncNote'], (res) => {
  toggle.checked = Boolean(res.patrolEnabled);
  if (res.lastSyncNote) statusEl.textContent = res.lastSyncNote;
});

toggle.addEventListener('change', () => {
  chrome.runtime.sendMessage(
    { type: 'EGEOTO_TOGGLE_AUTOPATROL', enabled: toggle.checked, intervalMinutes: 15 },
    () => {
      statusEl.textContent = toggle.checked
        ? 'Otonom Opera Gezgini aktif edildi (15 dk aralık).'
        : 'Otonom gezgin duraklatıldı.';
    }
  );
});

document.getElementById('scan-all-tabs').addEventListener('click', () => {
  statusEl.textContent = 'Açık Sahibinden ve Arabam.com sekmeleri taranıyor...';
  chrome.runtime.sendMessage({ type: 'EGEOTO_SCAN_OPEN_TABS' }, (res) => {
    statusEl.textContent = res && res.scanned > 0
      ? res.scanned + ' sekme tarandı (' + (res.totalExtracted || 0) + ' kart). Radara aktarılıyor...'
      : 'Açık Sahibinden veya Arabam.com sekmesi bulunamadı.';
  });
});

document.getElementById('deep-target').addEventListener('click', () => {
  statusEl.textContent = 'Otomobil derin tarama: Arabam.com (40 sayfa) + Sahibinden (60 sayfa)...';
  chrome.runtime.sendMessage({ type: 'EGEOTO_DEEP_CRAWL', mode: 'target' });
});

document.getElementById('inspect-details').addEventListener('click', () => {
  statusEl.textContent = 'Havuzdaki denetlenmemiş araçlar tek tek açılıp okunuyor...';
  chrome.runtime.sendMessage({ type: 'EGEOTO_INSPECT_UNINSPECTED' });
});

document.getElementById('deep-benchmark').addEventListener('click', () => {
  statusEl.textContent = 'Türkiye geneli muadil emsaller toplanıyor...';
  chrome.runtime.sendMessage({ type: 'EGEOTO_DEEP_CRAWL', mode: 'benchmark' });
});

document.getElementById('elec-all').addEventListener('click', () => {
  statusEl.textContent = 'Tam tarama: Sahibinden (iPhone/PS5/Laptop · 3G) + Letgo İzmir + Letgo Didim...';
  chrome.runtime.sendMessage({ type: 'EGEOTO_ELECTRONICS_CRAWL', mode: 'all' });
});

document.getElementById('elec-sahibinden').addEventListener('click', () => {
  statusEl.textContent = 'Sahibinden İzmir & Aydın/Didim (iPhone 11+, PS5, Laptop · Son 3 Gün) taranıyor...';
  chrome.runtime.sendMessage({ type: 'EGEOTO_ELECTRONICS_CRAWL', mode: 'sahibinden' });
});

document.getElementById('elec-letgo-izmir').addEventListener('click', () => {
  statusEl.textContent = 'Letgo Sadece İzmir: Konum çerezi kilitlenip iPhone/PS5/Laptop taranıyor...';
  chrome.runtime.sendMessage({ type: 'EGEOTO_ELECTRONICS_CRAWL', mode: 'letgo-izmir' });
});

document.getElementById('elec-letgo-didim').addEventListener('click', () => {
  statusEl.textContent = 'Letgo Sadece Didim: Konum çerezi kilitlenip iPhone/PS5/Laptop taranıyor...';
  chrome.runtime.sendMessage({ type: 'EGEOTO_ELECTRONICS_CRAWL', mode: 'letgo-didim' });
});

document.getElementById('sync-tab').addEventListener('click', async () => {
  statusEl.textContent = 'Aktif sekme okunuyor...';
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;
  chrome.runtime.sendMessage({ type: 'EGEOTO_EXTRACT_TAB', tabId: tab.id }, (res) => {
    if (res && res.error) {
      statusEl.textContent = 'Lütfen Sahibinden.com, Arabam.com veya Letgo sekmesinde deneyin.';
    } else if (res && res.blocked) {
      statusEl.textContent = 'Sayfada doğrulama görünüyor; geçip tekrar deneyin.';
    } else if (res && res.queued) {
      statusEl.textContent = (res.extractedCount || 'Sayfa') + ' veri açık Özgünerdey Business sekmesine iletiliyor...';
    } else {
      statusEl.textContent = (res && res.importedCount ? res.importedCount : 0) + ' ilan aktarıldı!';
    }
  });
});
`;

  const readmeTxt = `Özgünerdey Business — Opera Otonom Köprüsü Kurulumu (v1.9)
===================================================
1. Bu ZIP dosyasını bilgisayarınızda bir klasöre çıkartın (Örn: Ozgunerdey-Business-Opera-Eklenti).
2. Opera tarayıcınızda adres çubuğuna "opera://extensions" yazıp Enter'a basın.
3. Sağ üstten "Geliştirici Modu" (Developer Mode) anahtarını açın.
4. "Paketlenmemiş öğe yükle" (Load unpacked) butonuna tıklayıp çıkarttığınız klasörü seçin.
   (Daha önce yüklediyseniz aynı sayfada "Yenile" simgesine basmanız yeterlidir.)
5. v1.9 YENİLİKLERİ (ADRES DÜZELTMELERİ):
   - Letgo’nun tüm eski/404 kategori ve şehir slug’ları (g4000018, c3002, c3562, items/q-) kaldırıldı.
   - Gerçek Letgo Türkiye kategorileri bağlandı: iPhone (c15001), PlayStation 5 (c15097 arama), Dizüstü Bilgisayar/Laptop (c15020).
   - Letgo konum kilidi artık .letgo.com "location" çereziyle (İzmir=35, Aydın/Didim=9) sayfa açılmadan önce kurulur; "Daha Fazla Yükle" otomatik tıklanır.
   - Sahibinden’in tüm geçersiz slug’ları düzeltildi ve Dizüstü Bilgisayar (Laptop) eklendi: cep-telefonu-modeller-apple, kelime-ile-arama (PS5), bilgisayar-dizustu-notebook (address_city=35 İzmir ve address_city=9 Aydın/Didim · Son 3 Gün).
   - Sahibinden’de herhangi bir kategori 404 verirse otomatik olarak kelime-ile-arama yedek adresine geçer.
`;

  return [
    { name: 'manifest.json', content: manifestJson },
    { name: 'content.js', content: contentJs },
    { name: 'letgo_content.js', content: letgoContentJs },
    { name: 'app_bridge.js', content: appBridgeJs },
    { name: 'background.js', content: backgroundJs },
    { name: 'popup.html', content: popupHtml },
    { name: 'popup.js', content: popupJs },
    { name: 'KURULUM.txt', content: readmeTxt },
  ];
}
