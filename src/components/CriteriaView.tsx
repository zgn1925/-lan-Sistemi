import React, { useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import type { AegeanCity, RadarPreferences } from '../types/radar';
import {
  AEGEAN_CITIES,
  DEFAULT_PREFERENCES,
  normalizeWeights,
} from '../utils/scoring';

interface CriteriaViewProps {
  preferences: RadarPreferences;
  onSavePreferences: (next: RadarPreferences) => Promise<void>;
}

export function CriteriaView({
  preferences,
  onSavePreferences,
}: CriteriaViewProps) {
  const [draft, setDraft] = useState<RadarPreferences>(preferences);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);

  const normalized = normalizeWeights(draft.weights);

  const toggleCity = (city: string) => {
    const exists = draft.targetCities.includes(city);
    const nextCities = exists
      ? draft.targetCities.filter((c) => c !== city)
      : [...draft.targetCities, city];
    if (nextCities.length === 0) return;
    setDraft({ ...draft, targetCities: nextCities });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleaned: RadarPreferences = {
        ...draft,
        weights: normalizeWeights(draft.weights),
      };
      await onSavePreferences(cleaned);
      setDraft(cleaned);
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 headline-balance">
          Kişisel Tarama & 100 Puan Kriterleri
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Burada yaptığınız değişiklikler tüm araçların F/P puanını ve uygunluk durumunu anında yeniden hesaplar.
        </p>
      </div>

      {/* Location & Budget */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <h2 className="text-base font-bold text-slate-900">
          Bölge, Bütçe & Hasar Kuralları
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label
              htmlFor="base-city-select"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Ana Konumun (Mesafe buradan ölçülür)
            </label>
            <select
              id="base-city-select"
              value={draft.baseCity}
              onChange={(e) =>
                setDraft({ ...draft, baseCity: e.target.value as AegeanCity })
              }
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              {AEGEAN_CITIES.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="max-days-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Maksimum İlan Yaşı (Gün)
            </label>
            <input
              id="max-days-input"
              type="number"
              min={1}
              max={30}
              value={draft.maxDaysOld}
              onChange={(e) =>
                setDraft({ ...draft, maxDaysOld: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-700 mb-2">
            Taranacak İller
          </span>
          <div className="flex flex-wrap gap-3">
            {AEGEAN_CITIES.map((city) => {
              const checked = draft.targetCities.includes(city);
              return (
                <label
                  key={city}
                  className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCity(city)}
                    className="w-4 h-4 rounded border-slate-300 text-blue-700"
                  />
                  <span>{city}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label
              htmlFor="min-price-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Minimum Fiyat (TL)
            </label>
            <input
              id="min-price-input"
              type="number"
              step={5000}
              value={draft.minPrice}
              onChange={(e) =>
                setDraft({ ...draft, minPrice: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label
              htmlFor="max-price-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Maksimum Fiyat (TL)
            </label>
            <input
              id="max-price-input"
              type="number"
              step={5000}
              value={draft.maxPrice}
              onChange={(e) =>
                setDraft({ ...draft, maxPrice: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={draft.excludeHeavyDamage}
            onChange={(e) =>
              setDraft({ ...draft, excludeHeavyDamage: e.target.checked })
            }
            className="w-4 h-4 rounded border-slate-300 text-blue-700"
          />
          <span>
            Ağır hasar / pert / şase-podye işlemi olan ilanları otomatik olarak ele
          </span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-3 border-t border-slate-100">
          <div>
            <label
              htmlFor="target-profit-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Hedef Net Galerici Kârı (TL)
            </label>
            <input
              id="target-profit-input"
              type="number"
              step={2500}
              min={10000}
              value={draft.targetProfitTry ?? 45000}
              onChange={(e) =>
                setDraft({ ...draft, targetProfitTry: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label
              htmlFor="prep-cost-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Noter + Eksper + Kuaför Hazırlık Payı (TL)
            </label>
            <input
              id="prep-cost-input"
              type="number"
              step={500}
              min={2500}
              value={draft.prepCostTry ?? 7500}
              onChange={(e) =>
                setDraft({ ...draft, prepCostTry: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Scoring Weights */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              100 Puan Ağırlık Dağılımı
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Kaydettiğinizde ağırlıklar otomatik olarak toplam 100 puana dengelenir.
            </p>
          </div>
          <span className="font-mono text-sm font-semibold text-blue-700 tabular-nums">
            Toplam: 100 Puan
          </span>
        </div>

        <div className="space-y-4 pt-2">
          {(
            [
              ['price', 'Fiyat / Piyasa Değeri'],
              ['damage', 'Hasar, Tramer & Kaporta'],
              ['mileage', 'Kilometre & Model Yılı'],
              ['expense', 'Yapılacak Bakım & Masraflar'],
              ['distance', 'Konum & Mesafe Yakınlığı'],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor={`weight-${key}`} className="font-medium text-slate-700">
                  {label}
                </label>
                <span className="font-mono text-slate-900 tabular-nums">
                  Ham: {draft.weights[key]} · Etkisi: {normalized[key]} / 100
                </span>
              </div>
              <input
                id={`weight-${key}`}
                type="range"
                min={5}
                max={60}
                value={draft.weights[key]}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    weights: {
                      ...draft.weights,
                      [key]: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-blue-700"
              />
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setDraft(DEFAULT_PREFERENCES)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <RotateCcw className="w-4 h-4" />
          Varsayılana Dön
        </button>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
        >
          {savedOk ? (
            <>
              <Check className="w-4 h-4" />
              Kriterler Kaydedildi
            </>
          ) : saving ? (
            'Kaydediliyor...'
          ) : (
            'Kriterleri Kaydet ve Puanları Güncelle'
          )}
        </button>
      </div>
    </form>
  );
}
