import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import type { AnalyzedListing, RadarPreferences, WatchStatus } from '../types/radar';
import { DEFAULT_PREFERENCES, scoreListing } from '../utils/scoring';
import { extractListingNoFromUrlOrText } from '../utils/marketBenchmark';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function clampStr(val: string, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export async function ensureUserProfile(
  uid: string,
  email: string,
  displayName: string
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  try {
    const ref = doc(db, 'users', safeUid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: safeUid,
        email: clampStr(email || 'user@example.com', 200),
        displayName: clampStr(displayName || 'Kullanıcı', 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        email: clampStr(email || 'user@example.com', 200),
        displayName: clampStr(displayName || 'Kullanıcı', 120),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserPreferences(uid: string): Promise<RadarPreferences | null> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/settings/preferences`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid, 'settings', 'preferences'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      baseCity: (d.baseCity as RadarPreferences['baseCity']) || DEFAULT_PREFERENCES.baseCity,
      targetCities: Array.isArray(d.targetCities)
        ? d.targetCities.slice(0, 10)
        : DEFAULT_PREFERENCES.targetCities,
      minPrice: Number(d.minPrice ?? DEFAULT_PREFERENCES.minPrice),
      maxPrice: Number(d.maxPrice ?? DEFAULT_PREFERENCES.maxPrice),
      maxDaysOld: Number(d.maxDaysOld ?? DEFAULT_PREFERENCES.maxDaysOld),
      excludeHeavyDamage: Boolean(d.excludeHeavyDamage ?? true),
      weights: {
        price: Number(d.weightPrice ?? DEFAULT_PREFERENCES.weights.price),
        damage: Number(d.weightDamage ?? DEFAULT_PREFERENCES.weights.damage),
        mileage: Number(d.weightMileage ?? DEFAULT_PREFERENCES.weights.mileage),
        expense: Number(d.weightExpense ?? DEFAULT_PREFERENCES.weights.expense),
        distance: Number(d.weightDistance ?? DEFAULT_PREFERENCES.weights.distance),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPreferences(
  uid: string,
  prefs: RadarPreferences
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/settings/preferences`;
  const targetCities = (prefs.targetCities.length > 0 ? prefs.targetCities : ['İzmir'])
    .slice(0, 10)
    .map((c) => clampStr(c, 40));

  try {
    const ref = doc(db, 'users', safeUid, 'settings', 'preferences');
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: safeUid,
        baseCity: clampStr(prefs.baseCity, 40),
        targetCities,
        minPrice: Math.max(0, Number(prefs.minPrice)),
        maxPrice: Math.max(Number(prefs.minPrice), Number(prefs.maxPrice)),
        maxDaysOld: Math.max(1, Math.min(90, Number(prefs.maxDaysOld))),
        excludeHeavyDamage: Boolean(prefs.excludeHeavyDamage),
        weightPrice: Math.max(0, Math.min(100, Number(prefs.weights.price))),
        weightDamage: Math.max(0, Math.min(100, Number(prefs.weights.damage))),
        weightMileage: Math.max(0, Math.min(100, Number(prefs.weights.mileage))),
        weightExpense: Math.max(0, Math.min(100, Number(prefs.weights.expense))),
        weightDistance: Math.max(0, Math.min(100, Number(prefs.weights.distance))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        baseCity: clampStr(prefs.baseCity, 40),
        targetCities,
        minPrice: Math.max(0, Number(prefs.minPrice)),
        maxPrice: Math.max(Number(prefs.minPrice), Number(prefs.maxPrice)),
        maxDaysOld: Math.max(1, Math.min(90, Number(prefs.maxDaysOld))),
        excludeHeavyDamage: Boolean(prefs.excludeHeavyDamage),
        weightPrice: Math.max(0, Math.min(100, Number(prefs.weights.price))),
        weightDamage: Math.max(0, Math.min(100, Number(prefs.weights.damage))),
        weightMileage: Math.max(0, Math.min(100, Number(prefs.weights.mileage))),
        weightExpense: Math.max(0, Math.min(100, Number(prefs.weights.expense))),
        weightDistance: Math.max(0, Math.min(100, Number(prefs.weights.distance))),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAnalyzedListing(
  uid: string,
  listing: AnalyzedListing
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const safeListingId = sanitizeId(listing.id);
  const path = `users/${safeUid}/listings/${safeListingId}`;

  const payload = {
    ownerId: safeUid,
    platform: listing.platform,
    sourceUrl: clampStr(listing.sourceUrl, 1000),
    title: clampStr(listing.title || 'İlan', 240),
    brandModel: clampStr(listing.brandModel || 'Araç', 120),
    year: Math.max(1970, Math.min(2030, Math.round(listing.year))),
    price: Math.max(0, Math.min(50000000, Number(listing.price))),
    estimatedMarketValue: Math.max(0, Math.min(50000000, Number(listing.estimatedMarketValue))),
    estimatedExpense: Math.max(0, Math.min(10000000, Number(listing.estimatedExpense))),
    mileageKm: Math.max(0, Math.min(2000000, Math.round(listing.mileageKm))),
    fuelType: clampStr(listing.fuelType, 40),
    transmission: clampStr(listing.transmission, 40),
    city: clampStr(listing.city, 50),
    district: clampStr(listing.district, 60),
    distanceKm: Math.max(0, Math.min(3000, Math.round(listing.distanceKm))),
    listingDateStr: clampStr(listing.listingDateStr, 60),
    daysAgo: Math.max(0, Math.min(365, Math.round(listing.daysAgo))),
    heavyDamage: Boolean(listing.heavyDamage),
    tramerAmount: Math.max(0, Math.min(10000000, Number(listing.tramerAmount))),
    paintedPartsCount: Math.max(0, Math.min(25, Math.round(listing.paintedPartsCount))),
    replacedPartsCount: Math.max(0, Math.min(25, Math.round(listing.replacedPartsCount))),
    damageSummary: clampStr(listing.damageSummary, 600),
    expenseSummary: clampStr(listing.expenseSummary, 600),
    scoreTotal: Math.max(0, Math.min(100, Math.round(listing.scoreTotal))),
    verdict: clampStr(listing.verdict, 500),
    pros: (listing.pros ?? []).slice(0, 10).map((p) => clampStr(p, 200)),
    cons: (listing.cons ?? []).slice(0, 10).map((c) => clampStr(c, 200)),
    watchStatus: listing.watchStatus,
    personalNote: clampStr(listing.personalNote, 1500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', safeUid, 'listings', safeListingId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateListingWatchAndNote(
  uid: string,
  listingId: string,
  watchStatus: WatchStatus,
  personalNote: string
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const safeId = sanitizeId(listingId);
  const path = `users/${safeUid}/listings/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'listings', safeId), {
      watchStatus,
      personalNote: clampStr(personalNote, 1500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserListing(uid: string, listingId: string): Promise<void> {
  const safeUid = sanitizeId(uid);
  const safeId = sanitizeId(listingId);
  const path = `users/${safeUid}/listings/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'listings', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserListings(
  uid: string,
  prefs: RadarPreferences,
  onData: (listings: AnalyzedListing[]) => void,
  onError: (err: Error) => void
): () => void {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/listings`;
  const q = query(
    collection(db, 'users', safeUid, 'listings'),
    where('ownerId', '==', safeUid),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: AnalyzedListing[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const input = {
          platform: d.platform as AnalyzedListing['platform'],
          sourceUrl: String(d.sourceUrl ?? ''),
          title: String(d.title ?? ''),
          brandModel: String(d.brandModel ?? ''),
          year: Number(d.year ?? 2014),
          price: Number(d.price ?? 0),
          estimatedMarketValue: Number(d.estimatedMarketValue ?? 0),
          estimatedExpense: Number(d.estimatedExpense ?? 0),
          mileageKm: Number(d.mileageKm ?? 0),
          fuelType: String(d.fuelType ?? ''),
          transmission: String(d.transmission ?? ''),
          city: String(d.city ?? 'İzmir'),
          district: String(d.district ?? ''),
          listingDateStr: String(d.listingDateStr ?? ''),
          daysAgo: Number(d.daysAgo ?? 1),
          heavyDamage: Boolean(d.heavyDamage),
          tramerAmount: Number(d.tramerAmount ?? 0),
          paintedPartsCount: Number(d.paintedPartsCount ?? 0),
          replacedPartsCount: Number(d.replacedPartsCount ?? 0),
          damageSummary: String(d.damageSummary ?? ''),
          expenseSummary: String(d.expenseSummary ?? ''),
          verdict: String(d.verdict ?? ''),
          pros: Array.isArray(d.pros) ? d.pros : [],
          cons: Array.isArray(d.cons) ? d.cons : [],
        };
        const { distanceKm, breakdown } = scoreListing(input, prefs);
        const listingNo = extractListingNoFromUrlOrText(
          `${input.sourceUrl} ${String(d.personalNote ?? '')}`
        );
        return {
          ...input,
          listingNo,
          id: docSnap.id,
          distanceKm,
          scoreTotal: breakdown.total,
          scoreBreakdown: breakdown,
          watchStatus: (d.watchStatus as WatchStatus) || 'yeni',
          personalNote: String(d.personalNote ?? ''),
          createdAtIso: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : new Date().toISOString(),
          updatedAtIso: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : new Date().toISOString(),
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function countUserListings(uid: string): Promise<number> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/listings`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'listings'),
      where('ownerId', '==', safeUid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
