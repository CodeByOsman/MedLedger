export const NEAR_EXPIRY_DAYS = 90;

export function roundCurrency(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function formatKES(amount) {
  const num = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  return `KES ${num.toLocaleString('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(dateStr) {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getTodayISODate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysUntilExpiry(expiryDate) {
  if (!expiryDate) return 9999;
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const exp = new Date(expiryDate);
  const expMidnight = new Date(exp.getFullYear(), exp.getMonth(), exp.getDate());
  return Math.round((expMidnight.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
}

export function getBatchStatus(batch) {
  const days = daysUntilExpiry(batch.expiryDate);
  if (days < 0) return 'expired';
  if (days <= NEAR_EXPIRY_DAYS) return 'near-expiry';
  return 'healthy';
}

export function getValidBatches(batches = []) {
  return batches
    .filter((b) => b.quantity > 0 && getBatchStatus(b) !== 'expired')
    .sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime());
}

export function selectFefoBatch(batches = []) {
  const valid = getValidBatches(batches);
  return valid.length > 0 ? valid[0] : null;
}

export function getProductStockMetrics(product) {
  const batches = product.batches || [];
  let validUnits = 0;
  let expiredUnits = 0;
  let nearExpiryUnits = 0;
  let nearExpiryBatches = 0;
  let expiredBatches = 0;

  for (const batch of batches) {
    if (batch.quantity <= 0) continue;
    const status = getBatchStatus(batch);
    if (status === 'expired') {
      expiredUnits += batch.quantity;
      expiredBatches += 1;
    } else if (status === 'near-expiry') {
      validUnits += batch.quantity;
      nearExpiryUnits += batch.quantity;
      nearExpiryBatches += 1;
    } else {
      validUnits += batch.quantity;
    }
  }

  const fefoBatch = selectFefoBatch(batches);
  const packSize = product.packSize || 1;
  const fullPacks = Math.floor(validUnits / packSize);
  const looseUnits = validUnits % packSize;
  const isLowStock = validUnits <= (product.minThreshold || 0);

  return {
    validUnits,
    expiredUnits,
    nearExpiryUnits,
    nearExpiryBatches,
    expiredBatches,
    fefoBatch,
    fullPacks,
    looseUnits,
    isLowStock,
  };
}

export function formatStockSummary(units, product) {
  const packSize = product.packSize || 1;
  if (packSize <= 1) {
    return `${units} ${product.unitLabel || 'units'}`;
  }
  const packs = Math.floor(units / packSize);
  const loose = units % packSize;
  if (packs > 0 && loose > 0) {
    return `${packs} pk + ${loose} ${product.unitShort || 'u'} (${units})`;
  }
  if (packs > 0) {
    return `${packs} pk (${units} ${product.unitShort || 'u'})`;
  }
  return `${loose} ${product.unitShort || 'units'}`;
}

export function getUnitSellingPrice(product, batch, saleMode = 'pack') {
  if (!batch) return 0;
  const packPrice = Number(batch.sellingPrice || 0);
  if (saleMode === 'pack') return roundCurrency(packPrice);
  const packSize = product.packSize || 1;
  return roundCurrency(packPrice / packSize);
}

export function getUnitCostPrice(product, batch, saleMode = 'pack') {
  if (!batch) return 0;
  const packCost = Number(batch.costPrice || 0);
  if (saleMode === 'pack') return roundCurrency(packCost);
  const packSize = product.packSize || 1;
  return roundCurrency(packCost / packSize);
}

export function getBaseUnitsForCartItem(product, item) {
  const packSize = product.packSize || 1;
  return item.saleMode === 'pack' ? item.qty * packSize : item.qty;
}

export function calculateCartItemTotals(product, batch, item) {
  const unitPrice = getUnitSellingPrice(product, batch, item.saleMode);
  const unitCost = getUnitCostPrice(product, batch, item.saleMode);
  const grossLine = roundCurrency(unitPrice * item.qty);
  const discountPct = Number(item.discountPct || 0);
  const discountAmount = roundCurrency((grossLine * discountPct) / 100);
  const lineTotal = roundCurrency(grossLine - discountAmount);
  const lineCost = roundCurrency(unitCost * item.qty);

  const taxRate = Number(product.taxRate || 0);
  let netAmount = lineTotal;
  let vatAmount = 0;

  if (taxRate > 0) {
    netAmount = roundCurrency(lineTotal / (1 + taxRate));
    vatAmount = roundCurrency(lineTotal - netAmount);
  }

  return {
    unitPrice,
    unitCost,
    grossLine,
    discountAmount,
    lineTotal,
    lineCost,
    netAmount,
    vatAmount,
    profit: roundCurrency(netAmount - lineCost),
    baseUnits: getBaseUnitsForCartItem(product, item),
  };
}

export function checkAllergyConflict(product, customer) {
  if (!customer || !Array.isArray(customer.allergies) || customer.allergies.length === 0) {
    return null;
  }
  const allergen = (product.allergenGroup || '').toLowerCase();
  const ingredient = (product.activeIngredient || '').toLowerCase();
  const name = (product.brandName || '').toLowerCase();

  for (const rawAllergy of customer.allergies) {
    const allergy = rawAllergy.trim().toLowerCase();
    if (!allergy || allergy === 'none') continue;
    if (
      (allergen && allergen !== 'none' && (allergen.includes(allergy) || allergy.includes(allergen))) ||
      ingredient.includes(allergy) ||
      name.includes(allergy)
    ) {
      return {
        allergy: rawAllergy,
        reason: `${product.brandName} (${product.activeIngredient}) belongs to ${product.allergenGroup || product.activeIngredient}, conflicting with patient's recorded ${rawAllergy} allergy.`,
      };
    }
  }
  return null;
}

export function findGenericSubstitutes(targetProduct, allProducts = []) {
  if (!targetProduct) return [];
  const targetIng = (targetProduct.activeIngredient || '').trim().toLowerCase();
  return allProducts
    .filter((p) => {
      if (p.id === targetProduct.id) return false;
      const ing = (p.activeIngredient || '').trim().toLowerCase();
      if (ing !== targetIng) return false;
      const metrics = getProductStockMetrics(p);
      return metrics.validUnits > 0;
    })
    .sort((a, b) => {
      const aExact = a.strength === targetProduct.strength ? 0 : 1;
      const bExact = b.strength === targetProduct.strength ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      const aBatch = selectFefoBatch(a.batches);
      const bBatch = selectFefoBatch(b.batches);
      return (aBatch?.sellingPrice || 0) - (bBatch?.sellingPrice || 0);
    });
}

export function downloadCSV(filename, headers, rows) {
  const escapeCell = (val) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
