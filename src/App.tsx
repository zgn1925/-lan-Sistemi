import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { CheckCircle2, Cloud, FileSpreadsheet, LogIn, LogOut, Menu, X, Plus, RefreshCw, Square, Trash2 } from 'lucide-react';
import { auth, googleProvider, testFirestoreConnection } from './firebase';
import {
  deleteUserListing,
  ensureUserProfile,
  loadUserPreferences,
  saveAnalyzedListing,
  saveUserPreferences,
  subscribeUserListings,
  updateListingWatchAndNote,
} from './services/firestoreService';
import {
  appendListingVisitNote,
  DEFAULT_PREFERENCES,
  hasSoldOrRemovedSignal,
  isExcludedNonTargetVehicle,
  isSyntheticOrTestListing,
} from './utils/scoring';
import {
  applyBenchmarksAndRescore,
  computeMarketBenchmarks,
} from './utils/marketBenchmark';
import { loadPoolListings, savePoolListings } from './utils/localStore';
import { fetchApiJson } from './utils/safeFetchJson';
import type {
  AnalyzedListing,
  AutopilotStatusResponse,
  DiscoveredCandidate,
  PlatformId,
  RadarPreferences,
  WatchStatus,
} from './types/radar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RadarTable, type SortKey } from './components/RadarTable';
import { ListingDetailDrawer } from './components/ListingDetailDrawer';
import { AnalyzerView } from './components/AnalyzerView';
import { DiscoveryView } from './components/DiscoveryView';
import { CriteriaView } from './components/CriteriaView';
import { AutopilotView } from './components/AutopilotView';
import { ElectronicsRadarView } from './components/ElectronicsRadarView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { exportCarsToExcel } from './utils/excelExport';

type ActiveTab = 'radar' | 'electronics' | 'autopilot' | 'discover' | 'analyze' | 'criteria';

const LOCAL_LISTINGS_KEY = 'egeoto_radar_listings_v1';
const LOCAL_PREFS_KEY = 'egeoto_radar_prefs_v1';

function loadLocalPrefs(): RadarPreferences {
  try {
    const raw = localStorage.getItem(LOCAL_PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    return { ...DEFAULT_PREFERENCES, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function loadSyncFallbackListings(prefs: RadarPreferences): AnalyzedListing[] {
  try {
    const raw = localStorage.getItem(LOCAL_LISTINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AnalyzedListing[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [];
    }
    const realOnly = parsed.filter(
      (item) =>
        !isSyntheticOrTestListing(item) &&
        !hasSoldOrRemovedSignal(
          `${item.title || ''} ${item.verdict || ''} ${item.damageSummary || ''}`
        )
    );
    return applyBenchmarksAndRescore(realOnly, prefs);
  } catch {
    return [];
  }
}

function mergeListingPools(
  existing: AnalyzedListing[],
  incoming: AnalyzedListing[],
  prefs: RadarPreferences
): { merged: AnalyzedListing[]; addedOrUpdated: number } {
  const byKey = new Map<string, AnalyzedListing>();

  const makeKey = (item: AnalyzedListing) => {
    if (item.listingNo) return `${item.platform}:no:${item.listingNo}`;
    if (item.sourceUrl) return `url:${item.sourceUrl}`;
    return `id:${item.id}`;
  };

  for (const item of existing) {
    if (
      hasSoldOrRemovedSignal(
        `${item.title || ''} ${item.verdict || ''} ${item.damageSummary || ''}`
      )
    ) {
      continue;
    }
    byKey.set(makeKey(item), item);
  }

  let addedOrUpdated = 0;
  for (const item of incoming) {
    if (
      hasSoldOrRemovedSignal(
        `${item.title || ''} ${item.verdict || ''} ${item.damageSummary || ''}`
      )
    ) {
      continue;
    }
    const key = makeKey(item);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, item);
      addedOrUpdated++;
    } else {
      // Preserve user watchStatus, notes & valid summary fields when enriching or re-scanning
      const isGenericIncoming =
        item.brandModel.includes('Otomobil İlanı') ||
        item.title.includes('Otomobil İlanı');
      const next: AnalyzedListing = {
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
        rawDetailsFetched: Boolean(prev.rawDetailsFetched || item.rawDetailsFetched),
      };
      byKey.set(key, next);
      addedOrUpdated++;
    }
  }

  const merged = applyBenchmarksAndRescore(Array.from(byKey.values()), prefs);
  return { merged, addedOrUpdated };
}

function MainApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('radar');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [preferences, setPreferences] = useState<RadarPreferences>(() => loadLocalPrefs());
  const [listings, setListings] = useState<AnalyzedListing[]>(() =>
    loadSyncFallbackListings(loadLocalPrefs())
  );
  const [poolHydrated, setPoolHydrated] = useState(false);
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const [autoRunPeerTestKey, setAutoRunPeerTestKey] = useState<number>(0);
  const [recalcNotice, setRecalcNotice] = useState<string | null>(null);
  const [autopilotStatus, setAutopilotStatus] =
    useState<AutopilotStatusResponse | null>(null);
  const [batchInspecting, setBatchInspecting] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const batchAbortRef = useRef(false);

  // Radar filters
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<'all' | PlatformId>('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [onlyEligible, setOnlyEligible] = useState(false);
  const [onlyInspected, setOnlyInspected] = useState(false);
  const [showBenchmarks, setShowBenchmarks] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('score');

  // Pre-fill analyzer from discovery candidate
  const [analyzerDraft, setAnalyzerDraft] = useState<{
    url: string;
    rawText: string;
    key: number;
  }>({ url: '', rawText: '', key: 0 });

  const refreshAutopilotStatus = async () => {
    try {
      const data = await fetchApiJson<AutopilotStatusResponse>(
        '/api/autopilot/status',
        undefined,
        'Nöbetçi durumu alınamadı.'
      );
      setAutopilotStatus(data);
    } catch {
      // Non-fatal
    }
  };

  const syncServerPoolToLocal = async (): Promise<number> => {
    try {
      const data = await fetchApiJson<{ listings?: AnalyzedListing[] }>(
        '/api/autopilot/pool',
        undefined,
        'Sunucu havuzu alınamadı.'
      );
      const incoming = data.listings ?? [];
      if (incoming.length === 0) return 0;
      let added = 0;
      setListings((prev) => {
        const { merged, addedOrUpdated } = mergeListingPools(
          prev,
          incoming,
          preferences
        );
        added = addedOrUpdated;
        return merged;
      });
      return added || incoming.length;
    } catch {
      return 0;
    }
  };

  // Poll 7/24 autopilot status & sync newly caught server/Opera vehicles automatically
  useEffect(() => {
    refreshAutopilotStatus();
    syncServerPoolToLocal();
    const timer = setInterval(() => {
      refreshAutopilotStatus();
      syncServerPoolToLocal();
    }, 25000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen for live payloads & sold-removal signals relayed from EgeOto Opera Bridge (app_bridge.js)
  useEffect(() => {
    const handleBridgeMessage = async (event: MessageEvent) => {
      if (event.source !== window || !event.data) return;
      const msgSource = event.data.source;

      if (msgSource === 'egeoto-request-uninspected') {
        const targets = listings
          .filter(
            (l) =>
              !l.rawDetailsFetched &&
              l.poolRole !== 'benchmark' &&
              Boolean(l.sourceUrl) &&
              /^https?:\/\//i.test(l.sourceUrl)
          )
          .sort((a, b) => b.scoreTotal - a.scoreTotal)
          .slice(0, 80)
          .map((l) => ({
            id: l.id,
            platform: l.platform,
            listingNo: l.listingNo,
            sourceUrl: l.sourceUrl,
            title: l.title,
          }));
        window.postMessage(
          {
            source: 'egeoto-uninspected-list',
            requestId: event.data.requestId,
            listings: targets,
          },
          '*'
        );
        return;
      }

      if (msgSource === 'egeoto-opera-inspect-progress') {
        if (typeof event.data.message === 'string') {
          setRecalcNotice(event.data.message);
        }
        return;
      }

      if (
        msgSource !== 'egeoto-opera-bridge' &&
        msgSource !== 'egeoto-opera-remove-sold'
      ) {
        return;
      }

      const { queueId, bridgeToken, payload } = event.data as {
        queueId?: string;
        bridgeToken?: string;
        payload?: Record<string, unknown>;
      };
      if (!queueId || !bridgeToken || !payload) return;

      try {
        const res = await fetch('/api/ingest/browser-push', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${bridgeToken}`,
          },
          body: JSON.stringify(payload),
        });
        const raw = await res.text();
        const data = raw
          ? (JSON.parse(raw) as {
              importedCount?: number;
              removedSold?: boolean;
              listingNo?: string;
              pageUrl?: string;
              listings?: AnalyzedListing[];
              error?: string;
            })
          : {};
        if (!res.ok) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }

        if (msgSource === 'egeoto-opera-remove-sold' || data.removedSold) {
          const soldNo = String(payload.listingNo || data.listingNo || '').trim();
          const soldUrl = String(payload.pageUrl || data.pageUrl || '').split('?')[0];
          setListings((prev) => {
            const removed = prev.filter((item) => {
              const itemUrl = (item.sourceUrl || '').split('?')[0];
              const hitNo = Boolean(soldNo && item.listingNo === soldNo);
              const hitUrl = Boolean(soldUrl && itemUrl && itemUrl === soldUrl);
              return hitNo || hitUrl;
            });
            if (user) {
              for (const r of removed) {
                deleteUserListing(user.uid, r.id).catch(() => {});
              }
            }
            return prev.filter((item) => !removed.includes(item));
          });
          setRecalcNotice('Satılan veya yayından kaldırılan ilan Radar listesinden silindi.');
          setTimeout(() => setRecalcNotice(null), 4000);
          window.postMessage(
            {
              source: 'egeoto-app-ack',
              queueId,
              removedSold: true,
              importedCount: 0,
            },
            '*'
          );
          return;
        }

        const incoming = data.listings ?? [];
        if (incoming.length > 0) {
          setListings((prev) => {
            const { merged } = mergeListingPools(prev, incoming, preferences);
            return merged;
          });
          setRecalcNotice(
            `Opera Köprüsü’nden ${incoming.length} araç canlı olarak Radar havuzuna aktarıldı.`
          );
        }
        await refreshAutopilotStatus();
        window.postMessage(
          {
            source: 'egeoto-app-ack',
            queueId,
            importedCount: data.importedCount ?? incoming.length,
          },
          '*'
        );
      } catch (err) {
        window.postMessage(
          {
            source: 'egeoto-app-ack',
            queueId,
            importedCount: 0,
            error: err instanceof Error ? err.message : 'Aktarım başarısız',
          },
          '*'
        );
      }
    };

    window.addEventListener('message', handleBridgeMessage);
    return () => window.removeEventListener('message', handleBridgeMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferences, user, listings]);

  // Hydrate high-capacity IndexedDB pool on initial mount & purge any synthetic/test records
  useEffect(() => {
    let active = true;
    loadPoolListings().then((storedPool) => {
      if (!active) return;
      if (storedPool && storedPool.length > 0) {
        const realOnly = storedPool.filter(
          (item) =>
            !isSyntheticOrTestListing(item) &&
            !isExcludedNonTargetVehicle(item) &&
            !hasSoldOrRemovedSignal(
              `${item.title || ''} ${item.verdict || ''} ${item.damageSummary || ''}`
            )
        );
        setListings((current) => {
          const cleanCurrent = current.filter(
            (item) =>
              !isSyntheticOrTestListing(item) &&
              !isExcludedNonTargetVehicle(item) &&
              !hasSoldOrRemovedSignal(
                `${item.title || ''} ${item.verdict || ''} ${item.damageSummary || ''}`
              )
          );
          const { merged } = mergeListingPools(cleanCurrent, realOnly, preferences);
          return merged;
        });
      }
      setPoolHydrated(true);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist entire pool (including 1000+ listings) to IndexedDB asynchronously
  useEffect(() => {
    if (!poolHydrated) return;
    savePoolListings(listings);
    // Keep small localStorage fallback capped at 60 items so quota never overflows
    if (!user) {
      try {
        localStorage.setItem(
          LOCAL_LISTINGS_KEY,
          JSON.stringify(listings.slice(0, 60))
        );
        localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(preferences));
      } catch {
        // Ignore storage quota issues
      }
    }
  }, [listings, preferences, user, poolHydrated]);

  // Boot Firestore connection check & auth listener
  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          await ensureUserProfile(
            nextUser.uid,
            nextUser.email ?? 'kullanici@ozgunerdey.local',
            nextUser.displayName ?? 'Özgünerdey Business'
          );
          const remotePrefs = await loadUserPreferences(nextUser.uid);
          if (remotePrefs) {
            setPreferences(remotePrefs);
          } else {
            await saveUserPreferences(nextUser.uid, preferences);
          }
        } catch (err) {
          setAuthError(
            err instanceof Error ? err.message : 'Bulut profili yüklenemedi.'
          );
        }
      }
    });
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Subscribe to user's private Firestore listings, purge synthetic/test entries, and merge
  useEffect(() => {
    if (!authReady || !user) return;
    const unsub = subscribeUserListings(
      user.uid,
      preferences,
      (remoteItems) => {
        const realRemote: AnalyzedListing[] = [];
        for (const item of remoteItems) {
          if (isSyntheticOrTestListing(item)) {
            deleteUserListing(user.uid, item.id).catch(() => {});
          } else {
            realRemote.push(item);
          }
        }
        setListings((prev) => {
          const cleanPrev = prev.filter((item) => !isSyntheticOrTestListing(item));
          const { merged } = mergeListingPools(cleanPrev, realRemote, preferences);
          return merged;
        });
      },
      (err) => {
        setAuthError(err.message);
      }
    );
    return unsub;
  }, [authReady, user, preferences]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google girişi tamamlanamadı.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleAnalyzed = async (listing: AnalyzedListing) => {
    setListings((prev) => {
      const { merged } = mergeListingPools(prev, [listing], preferences);
      return merged;
    });
    if (user) {
      await saveAnalyzedListing(user.uid, listing);
    }
  };

  const handleAddPoolListings = (
    incoming: AnalyzedListing[],
    _sourceLabel: string
  ): number => {
    const cleanIncoming = incoming.filter((item) => !isExcludedNonTargetVehicle(item));
    if (cleanIncoming.length === 0) return 0;
    let addedCount = 0;
    setListings((prev) => {
      const { merged, addedOrUpdated } = mergeListingPools(
        prev,
        cleanIncoming,
        preferences
      );
      addedCount = addedOrUpdated;
      return merged;
    });
    return addedCount || cleanIncoming.length;
  };

  const handleRecomputeBenchmarks = () => {
    const cleanOnly = listings.filter(
      (item) =>
        !isSyntheticOrTestListing(item) &&
        !isExcludedNonTargetVehicle(item) &&
        !hasSoldOrRemovedSignal(
          `${item.title || ''} ${item.verdict || ''} ${item.damageSummary || ''}`
        )
    );
    const removedCount = listings.length - cleanOnly.length;
    if (removedCount > 0) {
      fetch('/api/autopilot/sold', { method: 'DELETE' }).catch(() => {});
    }
    const rescored = applyBenchmarksAndRescore(cleanOnly, preferences);
    setListings(rescored);
    const groupCount = computeMarketBenchmarks(rescored).size;
    setRecalcNotice(
      `${rescored.length} ilan için ${groupCount} emsal grubu öğrenildi ve 100 puanlar güncellendi${
        removedCount > 0 ? ` (${removedCount} satılan/elektrikli/kapsam dışı kayıt elendi)` : ''
      }.`
    );
    setTimeout(() => setRecalcNotice(null), 4000);
  };

  const detectOperaBridgeV14 = (): Promise<boolean> => {
    return new Promise((resolve) => {
      let settled = false;
      const onPong = (event: MessageEvent) => {
        if (event.source === window && event.data?.source === 'egeoto-bridge-pong') {
          settled = true;
          window.removeEventListener('message', onPong);
          resolve(true);
        }
      };
      window.addEventListener('message', onPong);
      window.postMessage({ source: 'egeoto-ping-bridge' }, '*');
      setTimeout(() => {
        if (!settled) {
          window.removeEventListener('message', onPong);
          resolve(false);
        }
      }, 220);
    });
  };

  const handleStopBatchInspect = () => {
    batchAbortRef.current = true;
  };

  const handleBatchRefreshDetails = async () => {
    if (batchInspecting) {
      handleStopBatchInspect();
      return;
    }

    const targets = listings.filter(
      (l) =>
        l.poolRole !== 'benchmark' &&
        (!l.rawDetailsFetched || !l.peersChecked)
    );

    if (targets.length === 0) {
      setRecalcNotice('Tüm hedef ilanların iç detayları yenilendi ve emsallerine bakıldı.');
      setTimeout(() => setRecalcNotice(null), 4000);
      return;
    }

    // If Opera Köprüsü is installed, also trigger detail page queue for uninspected links
    const hasOperaBridge = await detectOperaBridgeV14();
    const operaTargets = targets
      .filter((l) => !l.rawDetailsFetched && Boolean(l.sourceUrl) && /^https?:\/\//i.test(l.sourceUrl))
      .slice(0, 60)
      .map((l) => ({
        id: l.id,
        platform: l.platform,
        listingNo: l.listingNo,
        sourceUrl: l.sourceUrl,
        title: l.title,
      }));
    if (hasOperaBridge && operaTargets.length > 0) {
      window.postMessage(
        {
          source: 'egeoto-opera-inspect-start',
          listings: operaTargets,
        },
        '*'
      );
    }

    // Sequential server-side detail refresh + comparable peer research
    batchAbortRef.current = false;
    setBatchInspecting(true);
    setBatchProgress({ done: 0, total: targets.length });

    let inspectedCount = 0;
    let peersResearchedCount = 0;
    let soldCount = 0;
    let blockedCount = 0;

    for (let i = 0; i < targets.length; i++) {
      if (batchAbortRef.current) break;
      let currentCar = targets[i];
      let removed = false;
      setBatchProgress({ done: i + 1, total: targets.length });

      // 1) Refresh internal detail if not yet inspected (unless Opera Bridge handles Sahibinden)
      if (!currentCar.rawDetailsFetched && currentCar.sourceUrl && /^https?:\/\//i.test(currentCar.sourceUrl)) {
        try {
          const detailData = await fetchApiJson<{
            listing?: AnalyzedListing;
            detailsVerified?: boolean;
            removedSold?: boolean;
          }>(
            '/api/scout/listing-detail',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ listing: currentCar, preferences }),
            },
            'Detay çekilemedi.'
          );

          if (detailData.removedSold) {
            soldCount++;
            removed = true;
            await handleDeleteListing(currentCar.id);
          } else if (detailData.detailsVerified && detailData.listing) {
            inspectedCount++;
            currentCar = detailData.listing;
            await handleListingUpdated(currentCar);
          } else {
            blockedCount++;
          }
        } catch {
          blockedCount++;
        }
      }

      if (removed || batchAbortRef.current) continue;

      // 2) Research closest cheapest peers for this listing if not yet checked
      if (!currentCar.peersChecked) {
        try {
          const peerData = await fetchApiJson<{
            updatedListing?: AnalyzedListing;
            newBenchmarks?: AnalyzedListing[];
          }>(
            '/api/scout/peer-compare',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ listing: currentCar, preferences }),
            },
            'Emsal araştırması yapılamadı.'
          );

          if (peerData.newBenchmarks && peerData.newBenchmarks.length > 0) {
            handleAddPoolListings(peerData.newBenchmarks, 'toplu-emsal');
          }
          const updatedWithPeer: AnalyzedListing = peerData.updatedListing ?? {
            ...currentCar,
            peersChecked: true,
            peersCheckedAtIso: new Date().toISOString(),
          };
          peersResearchedCount++;
          await handleListingUpdated(updatedWithPeer);
        } catch {
          // Leave peersChecked false if peer-compare fails completely
        }
      }
    }

    setBatchInspecting(false);
    setBatchProgress(null);

    const stoppedNote = batchAbortRef.current ? ' (durduruldu)' : '';
    setRecalcNotice(
      `Toplu denetim tamamlandı${stoppedNote}: ${inspectedCount} iç detay, ${peersResearchedCount} emsal araştırması onaylandı${
        soldCount > 0 ? `, ${soldCount} satılan ilan silindi` : ''
      }${
        blockedCount > 0
          ? `. ${blockedCount} bot korumalı ilanın iç detayı Opera Köprüsü kuyruğuna iletildi.`
          : '.'
      }`
    );
    setTimeout(() => setRecalcNotice(null), 6500);
  };

  const handleClearAllListings = async () => {
    const oldListings = listings;
    setListings([]);
    setSelectedListingId(null);
    try {
      localStorage.removeItem(LOCAL_LISTINGS_KEY);
    } catch {
      // Ignore
    }
    fetch('/api/autopilot/pool', { method: 'DELETE' }).catch(() => {});
    if (user) {
      for (const item of oldListings) {
        deleteUserListing(user.uid, item.id).catch(() => {});
      }
    }
    setRecalcNotice('Tüm mevcut ve test kayıtları temizlendi. Artık yalnızca gerçek tarama ilanları listelenir.');
    setTimeout(() => setRecalcNotice(null), 4500);
  };

  const handleSaveStatusAndNote = async (
    id: string,
    watchStatus: WatchStatus,
    personalNote: string
  ) => {
    let targetListing: AnalyzedListing | undefined;
    setListings((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          targetListing = {
            ...item,
            watchStatus,
            personalNote,
            updatedAtIso: new Date().toISOString(),
          };
          return targetListing;
        }
        return item;
      })
    );

    if (user && targetListing) {
      try {
        await updateListingWatchAndNote(user.uid, id, watchStatus, personalNote);
      } catch {
        // Listing might only exist in local IndexedDB scan pool; save full tracked doc to Firestore
        await saveAnalyzedListing(user.uid, targetListing);
      }
    }
  };

  const handleListingUpdated = async (updated: AnalyzedListing) => {
    setListings((prev) => {
      const replaced = prev.map((item) =>
        item.id === updated.id ? updated : item
      );
      return applyBenchmarksAndRescore(replaced, preferences);
    });
    if (user && updated.watchStatus !== 'yeni') {
      await saveAnalyzedListing(user.uid, updated);
    }
  };

  const handleVisitListing = async (listing: AnalyzedListing) => {
    const nextNote = appendListingVisitNote(listing.personalNote, listing.listingNo);
    if (listing.listingNo && typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(listing.listingNo).catch(() => {});
    }
    setRecalcNotice(
      listing.listingNo
        ? `İlan No #${listing.listingNo} not alındı ve panoya kopyalandı — doğrudan ilana gidiliyor.`
        : 'İlan ziyareti not alındı — doğrudan ilana gidiliyor.'
    );
    setTimeout(() => setRecalcNotice(null), 4000);

    await handleSaveStatusAndNote(listing.id, listing.watchStatus, nextNote);
  };

  const handleDeleteListing = async (id: string) => {
    setListings((prev) => prev.filter((item) => item.id !== id));
    if (user) {
      try {
        await deleteUserListing(user.uid, id);
      } catch {
        // Ignore if listing was only in local IndexedDB pool
      }
    }
    setSelectedListingId(null);
  };

  const handleSavePreferences = async (next: RadarPreferences) => {
    setPreferences(next);
    setListings((prev) => applyBenchmarksAndRescore(prev, next));
    if (user) {
      await saveUserPreferences(user.uid, next);
    }
  };

  const handleImportCandidate = (candidate: DiscoveredCandidate) => {
    const prefillText = [
      candidate.title,
      candidate.listingNo ? `İlan No: ${candidate.listingNo}` : '',
      candidate.priceHint ? `${candidate.priceHint.toLocaleString('tr-TR')} TL` : '',
      candidate.kmHint ? `${candidate.kmHint.toLocaleString('tr-TR')} km` : '',
      candidate.city,
      candidate.publishedHint,
      candidate.snippet,
    ]
      .filter(Boolean)
      .join('\n');

    setAnalyzerDraft({
      url: candidate.url,
      rawText: prefillText,
      key: Date.now(),
    });
    setActiveTab('analyze');
  };

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    const filtered = listings.filter((car) => {
      if (!showBenchmarks && car.poolRole === 'benchmark') return false;
      if (platformFilter !== 'all' && car.platform !== platformFilter) return false;
      if (cityFilter !== 'all' && car.city !== cityFilter) return false;
      if (onlyEligible && !car.scoreBreakdown.eligible) return false;
      if (onlyInspected && !car.rawDetailsFetched) return false;
      if (q) {
        const hay = `${car.title} ${car.brandModel} ${car.listingNo ?? ''} ${car.city} ${car.district} ${car.personalNote} ${car.damageSummary}`.toLocaleLowerCase(
          'tr-TR'
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case 'profit':
          return (
            (b.dealerAnalysis?.projectedNetProfit ?? -999999) -
            (a.dealerAnalysis?.projectedNetProfit ?? -999999)
          );
        case 'price':
          return a.price - b.price;
        case 'netCost':
          return a.scoreBreakdown.netCost - b.scoreBreakdown.netCost;
        case 'km':
          return a.mileageKm - b.mileageKm;
        case 'distance':
          return a.distanceKm - b.distanceKm;
        case 'daysAgo':
          return a.daysAgo - b.daysAgo;
        case 'score':
        default:
          return b.scoreTotal - a.scoreTotal;
      }
    });
  }, [listings, platformFilter, cityFilter, onlyEligible, onlyInspected, showBenchmarks, searchQuery, sortKey]);

  const kpis = useMemo(() => {
    const targetOnly = listings.filter((l) => l.poolRole !== 'benchmark');
    const benchmarkCount = listings.length - targetOnly.length;
    const eligible = targetOnly.filter((l) => l.scoreBreakdown.eligible);
    const top = eligible.reduce<AnalyzedListing | null>(
      (best, cur) => (!best || cur.scoreTotal > best.scoreTotal ? cur : best),
      null
    );
    const bestProfitCar = eligible.reduce<AnalyzedListing | null>(
      (best, cur) =>
        !best ||
        (cur.dealerAnalysis?.projectedNetProfit ?? -999999) >
          (best.dealerAnalysis?.projectedNetProfit ?? -999999)
          ? cur
          : best,
      null
    );
    const peerGroups = computeMarketBenchmarks(listings);
    const learnedGroupsCount = Array.from(peerGroups.values()).filter(
      (g) => g.count >= 2
    ).length;

    const avgNet =
      eligible.length > 0
        ? Math.round(
            eligible.reduce((sum, l) => sum + l.scoreBreakdown.netCost, 0) /
              eligible.length
          )
        : 0;

    return {
      totalCount: targetOnly.length,
      allPoolCount: listings.length,
      benchmarkCount,
      eligibleCount: eligible.length,
      topScore: top?.scoreTotal ?? 0,
      topDiscount: top?.scoreBreakdown.marketDiffPercent ?? 0,
      topLabel: top
        ? `${top.brandModel} (${top.platform}${top.listingNo ? ` #${top.listingNo}` : ''})`
        : 'Kayıt yok',
      bestProfit: bestProfitCar?.dealerAnalysis?.projectedNetProfit ?? 0,
      bestProfitLabel: bestProfitCar
        ? `${bestProfitCar.brandModel} (Tavan ${Math.round(
            (bestProfitCar.dealerAnalysis?.maxBuyPrice ?? 0) / 1000
          )}k)`
        : 'Kayıt yok',
      peerGroupCount: peerGroups.size,
      learnedGroupsCount,
      avgNet,
      platformCounts: {
        sahibinden: listings.filter((l) => l.platform === 'sahibinden').length,
        arabam: listings.filter((l) => l.platform === 'arabam').length,
      },
    };
  }, [listings]);

  const selectedListing = useMemo(
    () => listings.find((l) => l.id === selectedListingId) ?? null,
    [listings, selectedListingId]
  );

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'radar', label: 'Otomobil' },
    { id: 'electronics', label: 'Elektronik' },
    { id: 'autopilot', label: '7/24 Nöbetçi' },
    { id: 'discover', label: 'Canlı Keşif' },
    { id: 'analyze', label: 'İlan Analizi' },
    { id: 'criteria', label: 'Kriterler' },
  ];

  return (
    <div data-egeoto-app="true" className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated cleanly */}
      <header className="bg-white border-b border-slate-200 px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8 sticky top-0 z-30">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Yan menüyü aç veya kapat"
            className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 rounded-lg shrink-0"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('radar');
            }}
            className="inline-flex items-center gap-2 font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap min-w-0"
          >
            <img
              src="/icon.svg"
              alt=""
              width={28}
              height={28}
              className="w-7 h-7 rounded-md shrink-0"
            />
            <span className="truncate">Özgünerdey Business</span>
          </a>
        </div>

        <nav
          aria-label="Ana gezinme"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-blue-700 text-slate-900 font-semibold'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => setActiveTab('analyze')}
            className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Yeni İlan Analizi</span>
            <span className="sm:hidden">Analiz</span>
          </button>
        </div>
      </header>

      {/* Mobile Nav Strip */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2 overflow-x-auto">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              activeTab === item.id
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Workspace: 264px Sidebar + Content */}
      <div className="flex-1 flex max-w-[1440px] w-full mx-auto">
        <aside
          className={`${
            mobileMenuOpen ? 'fixed inset-y-16 left-0 z-40 block' : 'hidden'
          } lg:block lg:static w-[264px] shrink-0 bg-white border-r border-slate-200 p-5 flex flex-col justify-between gap-6`}
        >
          <div className="space-y-6">
            <div className="space-y-2">
              <h2 className="text-xs font-semibold text-slate-500">
                Aktif Tarama Kapsamı
              </h2>
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Merkez</dt>
                  <dd className="font-medium text-slate-900">{preferences.baseCity}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">İller</dt>
                  <dd className="font-medium text-slate-900 text-right">
                    {preferences.targetCities.join(', ')}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Bütçe</dt>
                  <dd className="font-mono font-medium text-slate-900 tabular-nums">
                    {(preferences.minPrice / 1000).toFixed(0)}k–
                    {(preferences.maxPrice / 1000).toFixed(0)}k TL
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Güncellik</dt>
                  <dd className="font-medium text-slate-900">
                    Son {preferences.maxDaysOld} gün
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Hasar Kuralı</dt>
                  <dd className="font-medium text-slate-900">
                    {preferences.excludeHeavyDamage ? 'Ağır Hasarsız' : 'Tümü'}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-2">
              <h2 className="text-xs font-semibold text-slate-500">
                Platform Havuzu
              </h2>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-700">
                  <span>Sahibinden.com</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {kpis.platformCounts.sahibinden}
                  </span>
                </div>
                <div className="flex justify-between text-slate-700">
                  <span>Arabam.com</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {kpis.platformCounts.arabam}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-500">7/24 Nöbetçi</span>
                <span
                  className={`font-semibold ${
                    autopilotStatus?.enabled ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {autopilotStatus?.enabled ? 'Aktif' : 'Beklemede'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('autopilot')}
                className="w-full text-left text-xs text-blue-700 hover:underline font-medium"
              >
                Opera Köprüsü & Otonom Ayarlar →
              </button>
            </div>
          </div>

          {/* Open Access & Optional Cloud Backup */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Cloud className="w-3.5 h-3.5 text-emerald-700" />
              <span>Açık Erişim · Bulut Yedekleme</span>
            </div>

            {user ? (
              <div className="space-y-2.5">
                <div className="text-xs text-slate-600 truncate">{user.email}</div>
                <div className="text-xs text-emerald-700 font-medium">
                  Bulut senkronizasyonu aktif
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Çıkış Yap
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-500 leading-relaxed">
                  Giriş serbesttir — tüm özellikler doğrudan kullanılabilir. Cihazlar arası senkronizasyon için isteğe bağlı Google bağlayabilirsiniz.
                </p>
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Google ile Bağlan (İsteğe Bağlı)
                </button>
              </div>
            )}

            {authError && (
              <p className="text-xs text-red-700 break-words">{authError}</p>
            )}
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
          {activeTab === 'radar' && (
            <>
              <div className="flex flex-col gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 headline-balance">
                    Özgünerdey Business — Fiyat/Performans Radarı
                  </h1>
                  <p className="text-sm text-slate-600 mt-1">
                    Sahibinden.com ve Arabam.com ilan havuzundan emsaller öğrenilir; 70.000 km altı, elektrikli ve üretimi durmuş araçlar elenerek tüm liste 100 üzerinden sıralanır.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {listings.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = filteredListings.length > 0 ? filteredListings : listings;
                        const count = exportCarsToExcel(target);
                        setRecalcNotice(
                          `${count} araçlık havuz en iyiden kötüye sıralı Excel (.xlsx) dosyası olarak indirildi.`
                        );
                        setTimeout(() => setRecalcNotice(null), 4500);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Excel Oluştur
                    </button>
                  )}
                  {listings.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllListings}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Havuzu Temizle
                    </button>
                  )}
                  {listings.length > 0 && (
                    <button
                      type="button"
                      onClick={handleBatchRefreshDetails}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        batchInspecting
                          ? 'text-amber-800 bg-amber-100 hover:bg-amber-200'
                          : 'text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100'
                      }`}
                    >
                      {batchInspecting ? (
                        <>
                          <Square className="w-3.5 h-3.5" />
                          {`Durdur (${batchProgress?.done ?? 0}/${batchProgress?.total ?? 0})`}
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {`İç Detay & Emsal Araştır${
                            listings.filter(
                              (l) => l.poolRole !== 'benchmark' && (!l.rawDetailsFetched || !l.peersChecked)
                            ).length > 0
                              ? ` (${listings.filter((l) => l.poolRole !== 'benchmark' && (!l.rawDetailsFetched || !l.peersChecked)).length})`
                              : ''
                          }`}
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRecomputeBenchmarks}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Emsalleri Öğren & Yeniden Puanla
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('discover')}
                    className="px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap"
                  >
                    Toplu Tarama & Aktarım
                  </button>
                </div>
              </div>

              {recalcNotice && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-900">
                  {recalcNotice}
                </div>
              )}

              {/* Full-width 4-Column KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Kriterlere Uygun / Havuz</div>
                  <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {kpis.eligibleCount}
                    <span className="text-sm font-normal text-slate-400">
                      {' '}
                      / {kpis.totalCount}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {kpis.benchmarkCount > 0
                      ? `+${kpis.benchmarkCount} muadil emsal havuzda`
                      : 'Ağır hasarsız ve güncel'}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">F/P Rekoru</div>
                  <div className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">
                    {kpis.topScore}
                    <span className="text-sm font-normal text-slate-400">/100</span>
                    {kpis.topDiscount > 0 && (
                      <span className="text-xs font-medium text-emerald-700 ml-2">
                        -%{kpis.topDiscount}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600 truncate mt-0.5">
                    {kpis.topLabel}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Öğrenilen Emsal Grubu</div>
                  <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {kpis.peerGroupCount}
                    <span className="text-xs font-normal text-slate-400 ml-1.5">
                      grup
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {kpis.learnedGroupsCount} grupta çoklu emsal aktif
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">En Yüksek Galerici Kârı</div>
                  <div
                    className={`font-mono text-2xl font-bold tabular-nums mt-1 ${
                      kpis.bestProfit >= 40000 ? 'text-emerald-700' : 'text-slate-900'
                    }`}
                  >
                    {kpis.bestProfit >= 0 ? '+' : ''}
                    {Math.round(kpis.bestProfit / 1000).toLocaleString('tr-TR')}k TL
                  </div>
                  <div className="text-xs text-slate-600 truncate mt-0.5">
                    {kpis.bestProfitLabel}
                  </div>
                </div>
              </div>

              <RadarTable
                listings={filteredListings}
                selectedId={selectedListingId}
                onSelect={(car) => {
                  setAutoRunPeerTestKey(0);
                  setSelectedListingId(car.id);
                }}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                platformFilter={platformFilter}
                onPlatformFilterChange={setPlatformFilter}
                cityFilter={cityFilter}
                onCityFilterChange={setCityFilter}
                onlyEligible={onlyEligible}
                onOnlyEligibleChange={setOnlyEligible}
                onlyInspected={onlyInspected}
                onOnlyInspectedChange={setOnlyInspected}
                showBenchmarks={showBenchmarks}
                onShowBenchmarksChange={setShowBenchmarks}
                benchmarkCount={kpis.benchmarkCount}
                sortKey={sortKey}
                onSortKeyChange={setSortKey}
                onResetFilters={() => {
                  setSearchQuery('');
                  setPlatformFilter('all');
                  setCityFilter('all');
                  setOnlyEligible(false);
                  setOnlyInspected(false);
                }}
                onOpenAnalyzer={() => setActiveTab('analyze')}
                onVisitListing={handleVisitListing}
                onOpenPeerTest={(car) => {
                  setSelectedListingId(car.id);
                  setAutoRunPeerTestKey(Date.now());
                }}
              />
            </>
          )}

          {activeTab === 'electronics' && <ElectronicsRadarView />}

          {activeTab === 'autopilot' && (
            <AutopilotView
              preferences={preferences}
              status={autopilotStatus}
              onRefreshStatus={refreshAutopilotStatus}
              onSyncServerPool={syncServerPoolToLocal}
              onSelectListing={(car) => {
                setListings((prev) => {
                  const { merged } = mergeListingPools(prev, [car], preferences);
                  return merged;
                });
                setSelectedListingId(car.id);
              }}
              onVisitListing={handleVisitListing}
            />
          )}

          {activeTab === 'discover' && (
            <DiscoveryView
              preferences={preferences}
              onImportCandidate={handleImportCandidate}
              onAddPoolListings={handleAddPoolListings}
            />
          )}

          {activeTab === 'analyze' && (
            <AnalyzerView
              key={analyzerDraft.key}
              preferences={preferences}
              initialUrl={analyzerDraft.url}
              initialRawText={analyzerDraft.rawText}
              onAnalyzed={handleAnalyzed}
            />
          )}

          {activeTab === 'criteria' && (
            <CriteriaView
              preferences={preferences}
              onSavePreferences={handleSavePreferences}
            />
          )}
        </main>
      </div>

      <ListingDetailDrawer
        listing={selectedListing}
        allListings={listings}
        preferences={preferences}
        autoRunPeerTestKey={autoRunPeerTestKey}
        onClose={() => {
          setSelectedListingId(null);
          setAutoRunPeerTestKey(0);
        }}
        onSaveStatusAndNote={handleSaveStatusAndNote}
        onDelete={handleDeleteListing}
        onListingUpdated={handleListingUpdated}
        onAddBenchmarks={(items) => handleAddPoolListings(items, 'emsal-testi')}
        onVisitListing={handleVisitListing}
      />

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
