import * as XLSX from 'xlsx';
import type { AnalyzedListing } from '../types/radar';
import type { ElectronicsListing } from '../types/electronics';
import { CATEGORY_LABELS, resolveElectronicsListingUrl } from './electronics';
import { resolveListingUrl } from './scoring';

function formatStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`;
}

export function exportCarsToExcel(listings: AnalyzedListing[], filenamePrefix = 'Ozgunerdey-Otomobil-Havuzu'): number {
  const targetOnly = listings.filter((l) => l.poolRole !== 'benchmark');
  const sorted = [...(targetOnly.length > 0 ? targetOnly : listings)].sort((a, b) => {
    if (b.scoreTotal !== a.scoreTotal) return b.scoreTotal - a.scoreTotal;
    const profA = a.dealerAnalysis?.projectedNetProfit ?? -999999;
    const profB = b.dealerAnalysis?.projectedNetProfit ?? -999999;
    return profB - profA;
  });

  const rows = sorted.map((car, index) => {
    const dealer = car.dealerAnalysis;
    const commentParts = [
      dealer?.dealerVerdict || car.verdict,
      car.pros?.length ? `Artılar: ${car.pros.join('; ')}` : '',
      car.cons?.length ? `Eksiler: ${car.cons.join('; ')}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    return {
      'Sıra': index + 1,
      'F/P Puanı (/100)': car.scoreTotal,
      'Uygunluk': car.scoreBreakdown.eligible ? 'Uygun' : `Elendi (${car.scoreBreakdown.disqualifiedReason || '-'})`,
      'Karar': dealer?.dealerCall || '-',
      'Marka / Model': car.brandModel,
      'Yıl': car.year,
      'İlan Fiyatı (TL)': car.price,
      'Tahmini Emsal (TL)': car.estimatedMarketValue,
      'Piyasa Farkı (%)': car.scoreBreakdown.marketDiffPercent,
      'Masraf (TL)': car.estimatedExpense,
      'Net Maliyet (TL)': car.scoreBreakdown.netCost,
      'Galerici Kâr Tahmini (TL)': dealer?.projectedNetProfit ?? 0,
      'Tavan Alış (TL)': dealer?.maxBuyPrice ?? 0,
      'Kilometre': car.mileageKm,
      'Yakıt': car.fuelType,
      'Vites': car.transmission,
      'Hasar / Tramer': car.heavyDamage
        ? 'Ağır Hasar Kayıtlı'
        : car.tramerAmount > 0
          ? `${car.tramerAmount.toLocaleString('tr-TR')} TL`
          : 'Tramer Yok',
      'Değişen / Boya': `${car.replacedPartsCount} değişen / ${car.paintedPartsCount} boya`,
      'Şehir / İlçe': `${car.city} / ${car.district || '-'}`,
      'İlan Tarihi': car.listingDateStr,
      'Platform': car.platform.toUpperCase(),
      'İlan No': car.listingNo || '',
      'İç Detay': car.rawDetailsFetched ? 'Evet' : 'Hayır',
      'Emsal Bakıldı': car.peersChecked ? 'Evet' : 'Hayır',
      'Yorumlarımız': commentParts,
      'Kişisel Not': car.personalNote || '',
      'İlan Linki': resolveListingUrl(car),
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 13 },
    { wch: 16 },
    { wch: 24 },
    { wch: 28 },
    { wch: 7 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 13 },
    { wch: 15 },
    { wch: 18 },
    { wch: 14 },
    { wch: 12 },
    { wch: 10 },
    { wch: 11 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 13 },
    { wch: 14 },
    { wch: 9 },
    { wch: 12 },
    { wch: 60 },
    { wch: 30 },
    { wch: 45 },
  ];
  ws['!autofilter'] = { ref: ws['!ref'] || 'A1:AA1' };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Otomobil F-P Sıralı');
  XLSX.writeFile(wb, `${filenamePrefix}_${formatStamp()}.xlsx`);
  return rows.length;
}

export function exportElectronicsToExcel(
  listings: ElectronicsListing[],
  filenamePrefix = 'Ozgunerdey-Elektronik-Havuzu'
): number {
  const sorted = [...listings].sort((a, b) => {
    if (b.scoreTotal !== a.scoreTotal) return b.scoreTotal - a.scoreTotal;
    if (b.marketDiffPercent !== a.marketDiffPercent) return b.marketDiffPercent - a.marketDiffPercent;
    return b.estimatedProfit - a.estimatedProfit;
  });

  const rows = sorted.map((item, index) => {
    const commentParts = [
      item.verdict,
      item.pros?.length ? `Artılar: ${item.pros.join('; ')}` : '',
      item.cons?.length ? `Eksiler: ${item.cons.join('; ')}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    return {
      'Sıra': index + 1,
      'F/P Puanı (/100)': item.scoreTotal,
      'Karar': item.dealCall,
      'Kategori': CATEGORY_LABELS[item.category],
      'Ürün / Model': item.brandModel,
      'Özellik / Hafıza': item.storageOrSpec,
      'İlan Fiyatı (TL)': item.price,
      'Piyasa Emsali (TL)': item.estimatedMarketValue,
      'Piyasa Farkı (%)': item.marketDiffPercent,
      'Tahmini Marj (TL)': item.estimatedProfit,
      'Kâr Oranı (%)': item.roiPercent ?? 0,
      'Hızlı Satış (TL)': item.quickSalePrice ?? item.estimatedMarketValue,
      'Pazarlık Hedefi (TL)': item.negotiationTargetPrice,
      'Tavan Alış (TL)': item.maxBuyPrice,
      'Fiyat Doğrulandı': item.priceVerified ? 'Evet' : 'İlana girip kontrol et',
      'Durum': item.isForeignDevice ? 'Yurt Dışı / Kayıtsız Riski' : item.condition === 'sifir_gibi' ? 'Sıfır Gibi' : item.condition === 'cok_iyi' ? 'Çok İyi' : item.condition === 'iyi' ? 'İyi' : item.condition === 'orta' ? 'Orta' : 'Belirtilmemiş',
      'Pil Sağlığı': typeof item.batteryHealth === 'number' ? `%${item.batteryHealth}` : '-',
      'Şehir / İlçe': `${item.city} / ${item.district || '-'}`,
      'İlan Tarihi': item.listingDateStr,
      'Platform': item.platform === 'sahibinden' ? 'Sahibinden' : item.platform === 'letgo' ? 'Letgo' : 'Manuel',
      'İlan No': item.listingNo || '',
      'İç Detay': item.rawDetailsFetched ? 'Evet' : 'Hayır',
      'Emsal Bakıldı': item.peersChecked ? 'Evet' : 'Hayır',
      'Yorumlarımız': commentParts,
      'Kişisel Not': item.personalNote || '',
      'İlan Linki': resolveElectronicsListingUrl(item),
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 13 },
    { wch: 22 },
    { wch: 20 },
    { wch: 24 },
    { wch: 18 },
    { wch: 15 },
    { wch: 16 },
    { wch: 14 },
    { wch: 15 },
    { wch: 12 },
    { wch: 15 },
    { wch: 16 },
    { wch: 14 },
    { wch: 20 },
    { wch: 22 },
    { wch: 11 },
    { wch: 18 },
    { wch: 14 },
    { wch: 12 },
    { wch: 14 },
    { wch: 9 },
    { wch: 12 },
    { wch: 60 },
    { wch: 28 },
    { wch: 45 },
  ];
  ws['!autofilter'] = { ref: ws['!ref'] || 'A1:Z1' };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Elektronik F-P Sıralı');
  XLSX.writeFile(wb, `${filenamePrefix}_${formatStamp()}.xlsx`);
  return rows.length;
}
