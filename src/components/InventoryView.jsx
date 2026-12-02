import { Fragment, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  PackagePlus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  daysUntilExpiry,
  downloadCSV,
  formatDate,
  formatDateTime,
  formatKES,
  formatStockSummary,
  getBatchStatus,
  getProductStockMetrics,
  getTodayISODate,
  roundCurrency,
} from '../utils/pharmacyUtils';

export default function InventoryView({
  products = [],
  writeOffs = [],
  roleMode = 'pharmacist',
  initialFilter = 'all',
  onReceiveDelivery,
  onWriteOffStock,
  onUpdateThreshold,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(initialFilter);
  const [expandedIds, setExpandedIds] = useState(() => {
    const multiBatch = products.filter((p) => p.batches.length > 1).map((p) => p.id);
    return new Set(multiBatch.slice(0, 2));
  });

  // Modals
  const [showReceiveModal, setShowReceiveModal] = useState(false);
  const [receiveMode, setReceiveMode] = useState('existing'); // 'existing' | 'new'
  const [receiveForm, setReceiveForm] = useState({
    productId: products[0]?.id || '',
    sku: '',
    barcode: '',
    brandName: '',
    activeIngredient: '',
    strength: '',
    category: 'OTC Painkillers',
    regulatoryClass: 'OTC',
    taxRate: '0',
    packSize: '10',
    packLabel: 'Box (10 Tabs)',
    unitLabel: 'Tablet',
    unitShort: 'tab',
    minThreshold: '30',
    allergenGroup: 'None',
    batchNumber: '',
    mfgDate: getTodayISODate(),
    expiryDate: '',
    packsReceived: '5',
    costPrice: '',
    sellingPrice: '',
    supplier: '',
  });

  const [writeOffTarget, setWriteOffTarget] = useState(null);
  const [writeOffForm, setWriteOffForm] = useState({
    productId: '',
    batchId: '',
    quantity: '',
    reason: 'Expired Stock Quarantine',
  });

  // Portfolio Metrics
  const inventoryStats = useMemo(() => {
    let totalValidUnits = 0;
    let totalRetailValue = 0;
    let totalCostValue = 0;
    let nearExpiryValue = 0;
    let nearExpiryBatchCount = 0;
    let expiredBatchCount = 0;
    let expiredUnits = 0;
    let lowStockCount = 0;

    for (const p of products) {
      const metrics = getProductStockMetrics(p);
      if (metrics.isLowStock) lowStockCount += 1;
      totalValidUnits += metrics.validUnits;
      expiredUnits += metrics.expiredUnits;
      nearExpiryBatchCount += metrics.nearExpiryBatches;
      expiredBatchCount += metrics.expiredBatches;

      for (const b of p.batches) {
        if (b.quantity <= 0) continue;
        const status = getBatchStatus(b);
        const packSize = p.packSize || 1;
        const retailVal = (b.quantity / packSize) * b.sellingPrice;
        const costVal = (b.quantity / packSize) * b.costPrice;

        if (status !== 'expired') {
          totalRetailValue += retailVal;
          totalCostValue += costVal;
        }
        if (status === 'near-expiry') {
          nearExpiryValue += retailVal;
        }
      }
    }

    return {
      totalSkus: products.length,
      totalValidUnits,
      totalRetailValue: roundCurrency(totalRetailValue),
      totalCostValue: roundCurrency(totalCostValue),
      nearExpiryValue: roundCurrency(nearExpiryValue),
      nearExpiryBatchCount,
      expiredBatchCount,
      expiredUnits,
      lowStockCount,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const metrics = getProductStockMetrics(p);

      if (statusFilter === 'near-expiry' && metrics.nearExpiryBatches === 0) return false;
      if (statusFilter === 'expired' && metrics.expiredBatches === 0) return false;
      if (statusFilter === 'low-stock' && !metrics.isLowStock) return false;

      if (!q) return true;
      const matchesProduct =
        p.brandName.toLowerCase().includes(q) ||
        p.activeIngredient.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q);
      const matchesBatch = p.batches.some((b) =>
        b.batchNumber.toLowerCase().includes(q)
      );
      return matchesProduct || matchesBatch;
    });
  }, [products, searchQuery, statusFilter]);

  const toggleExpand = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openReceiveModal = (presetProductId = '') => {
    const targetId = presetProductId || products[0]?.id || '';
    const existing = products.find((p) => p.id === targetId);
    const latestBatch = existing?.batches[existing.batches.length - 1];

    setReceiveMode('existing');
    setReceiveForm((f) => ({
      ...f,
      productId: targetId,
      batchNumber: '',
      mfgDate: getTodayISODate(),
      expiryDate: '',
      packsReceived: '5',
      costPrice: latestBatch ? String(latestBatch.costPrice) : '',
      sellingPrice: latestBatch ? String(latestBatch.sellingPrice) : '',
      supplier: latestBatch?.supplier || '',
    }));
    setShowReceiveModal(true);
  };

  const handleReceiveSubmit = (e) => {
    e.preventDefault();
    const packs = Number(receiveForm.packsReceived || 0);
    if (packs <= 0 || !receiveForm.batchNumber.trim() || !receiveForm.expiryDate) return;

    if (receiveMode === 'existing') {
      const prod = products.find((p) => p.id === receiveForm.productId);
      if (!prod) return;
      const unitsAdded = packs * (prod.packSize || 1);
      onReceiveDelivery({
        isNewProduct: false,
        productId: prod.id,
        batch: {
          batchNumber: receiveForm.batchNumber.trim().toUpperCase(),
          mfgDate: receiveForm.mfgDate,
          expiryDate: receiveForm.expiryDate,
          costPrice: roundCurrency(Number(receiveForm.costPrice || 0)),
          sellingPrice: roundCurrency(Number(receiveForm.sellingPrice || 0)),
          quantity: unitsAdded,
          supplier: receiveForm.supplier.trim() || 'Direct Supplier',
        },
      });
    } else {
      const packSize = Math.max(1, Number(receiveForm.packSize || 1));
      const unitsAdded = packs * packSize;
      onReceiveDelivery({
        isNewProduct: true,
        product: {
          sku: receiveForm.sku.trim().toUpperCase() || `SKU-${Date.now().toString().slice(-4)}`,
          barcode: receiveForm.barcode.trim() || `${Date.now()}`,
          brandName: receiveForm.brandName.trim(),
          activeIngredient: receiveForm.activeIngredient.trim(),
          strength: receiveForm.strength.trim(),
          category: receiveForm.category,
          regulatoryClass: receiveForm.regulatoryClass,
          taxRate: Number(receiveForm.taxRate || 0),
          packSize,
          packLabel: receiveForm.packLabel.trim() || `Box (${packSize})`,
          unitLabel: receiveForm.unitLabel.trim() || 'Unit',
          unitShort: receiveForm.unitShort.trim() || 'u',
          minThreshold: Number(receiveForm.minThreshold || 20),
          allergenGroup: receiveForm.allergenGroup.trim() || 'None',
        },
        batch: {
          batchNumber: receiveForm.batchNumber.trim().toUpperCase(),
          mfgDate: receiveForm.mfgDate,
          expiryDate: receiveForm.expiryDate,
          costPrice: roundCurrency(Number(receiveForm.costPrice || 0)),
          sellingPrice: roundCurrency(Number(receiveForm.sellingPrice || 0)),
          quantity: unitsAdded,
          supplier: receiveForm.supplier.trim() || 'Direct Supplier',
        },
      });
    }

    setShowReceiveModal(false);
  };

  const openWriteOffModal = (product, batch) => {
    setWriteOffTarget({ product, batch });
    setWriteOffForm({
      productId: product.id,
      batchId: batch.id,
      quantity: String(batch.quantity),
      reason:
        getBatchStatus(batch) === 'expired'
          ? 'Expired Stock Quarantine'
          : 'Damaged / Broken Pack',
    });
  };

  const handleWriteOffSubmit = (e) => {
    e.preventDefault();
    if (!writeOffTarget) return;
    const qty = Math.min(
      writeOffTarget.batch.quantity,
      Math.max(1, Number(writeOffForm.quantity || 0))
    );
    onWriteOffStock({
      productId: writeOffTarget.product.id,
      batchId: writeOffTarget.batch.id,
      quantity: qty,
      reason: writeOffForm.reason,
      loggedBy: roleMode === 'pharmacist' ? 'Pharmacist' : 'Cashier',
    });
    setWriteOffTarget(null);
  };

  const handleExportReorderCSV = () => {
    const lowItems = products.filter((p) => getProductStockMetrics(p).isLowStock);
    const headers = [
      'SKU',
      'Brand Name',
      'Active Ingredient',
      'Strength',
      'Current Valid Units',
      'Min Threshold',
      'Suggested Order Packs',
    ];
    const rows = lowItems.map((p) => {
      const m = getProductStockMetrics(p);
      const deficit = Math.max(p.packSize, p.minThreshold * 2 - m.validUnits);
      const suggestedPacks = Math.ceil(deficit / (p.packSize || 1));
      return [
        p.sku,
        p.brandName,
        p.activeIngredient,
        p.strength,
        m.validUnits,
        p.minThreshold,
        suggestedPacks,
      ];
    });
    downloadCSV(`medledger-reorder-list-${getTodayISODate()}.csv`, headers, rows);
  };

  return (
    <div className="max-w-[1600px] mx-auto px-4 lg:px-6 py-5 space-y-5">
      {/* Header & Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Inventory &amp; Batch Control
          </h1>
          <p className="text-sm text-slate-500">
            FEFO batch tracking, 90-day expiry quarantine, and supplier purchase entry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportReorderCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export Reorder CSV</span>
          </button>
          <button
            type="button"
            onClick={() => openReceiveModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <PackagePlus className="w-4 h-4" aria-hidden="true" />
            <span>Receive Supplier Delivery</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Retail Stock Value</div>
          <div className="font-display text-xl font-bold text-slate-900 tabular-nums mt-1">
            {formatKES(inventoryStats.totalRetailValue)}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {inventoryStats.totalSkus} SKUs · {inventoryStats.totalValidUnits.toLocaleString()} valid units
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">
            {roleMode === 'pharmacist' ? 'Inventory Cost Value' : 'Near-Expiry Batches'}
          </div>
          <div className="font-display text-xl font-bold text-slate-900 tabular-nums mt-1">
            {roleMode === 'pharmacist'
              ? formatKES(inventoryStats.totalCostValue)
              : inventoryStats.nearExpiryBatchCount}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {roleMode === 'pharmacist'
              ? 'Wholesale capital locked in stock'
              : 'Batches within 90-day clearance window'}
          </div>
        </div>

        <div className="bg-white border border-amber-200 rounded-xl p-4">
          <div className="text-xs font-medium text-amber-800 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Expiring Within 90 Days</span>
          </div>
          <div className="font-display text-xl font-bold text-amber-800 tabular-nums mt-1">
            {formatKES(inventoryStats.nearExpiryValue)}
          </div>
          <div className="text-xs text-amber-700 mt-1 tabular-nums">
            {inventoryStats.nearExpiryBatchCount} batch(es) flagged for clearance
          </div>
        </div>

        <div className="bg-white border border-red-200 rounded-xl p-4">
          <div className="text-xs font-medium text-red-800 flex items-center gap-1.5">
            <AlertOctagon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Expired &amp; Low-Stock Alerts</span>
          </div>
          <div className="font-display text-xl font-bold text-red-700 tabular-nums mt-1">
            {inventoryStats.expiredBatchCount} Expired · {inventoryStats.lowStockCount} Low
          </div>
          <div className="text-xs text-red-700 mt-1 tabular-nums">
            {inventoryStats.expiredUnits} expired units blocked from POS
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: 'all', label: `All Products (${products.length})` },
            {
              id: 'near-expiry',
              label: `Near-Expiry <=90d (${inventoryStats.nearExpiryBatchCount})`,
            },
            { id: 'expired', label: `Expired (${inventoryStats.expiredBatchCount})` },
            { id: 'low-stock', label: `Reorder List (${inventoryStats.lowStockCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-80">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by drug, generic, SKU, or batch #..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-2 focus:outline-teal-600"
          />
        </div>
      </div>

      {/* Batch-Level Inventory Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-4 w-8"></th>
                <th className="py-3 px-3">Drug / Molecule</th>
                <th className="py-3 px-3">Class &amp; Tax</th>
                <th className="py-3 px-3 text-right">Valid Stock</th>
                <th className="py-3 px-3 text-right">Reorder Threshold</th>
                <th className="py-3 px-3">Expiry Health</th>
                {roleMode === 'pharmacist' && (
                  <th className="py-3 px-3 text-right">Cost / Pack</th>
                )}
                <th className="py-3 px-3 text-right">Retail / Pack</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td
                    colSpan={roleMode === 'pharmacist' ? 9 : 8}
                    className="py-12 text-center text-slate-500"
                  >
                    No inventory items match the active filter.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product) => {
                  const metrics = getProductStockMetrics(product);
                  const isExpanded = expandedIds.has(product.id);
                  const fefo = metrics.fefoBatch;

                  let healthLabel = 'Healthy';
                  let healthClass = 'text-emerald-700';
                  let HealthIcon = CheckCircle2;

                  if (metrics.expiredBatches > 0 && metrics.validUnits === 0) {
                    healthLabel = 'All Batches Expired';
                    healthClass = 'text-red-700';
                    HealthIcon = AlertOctagon;
                  } else if (metrics.expiredBatches > 0) {
                    healthLabel = `${metrics.expiredBatches} Expired Batch`;
                    healthClass = 'text-red-700';
                    HealthIcon = AlertOctagon;
                  } else if (metrics.nearExpiryBatches > 0) {
                    const days = fefo ? daysUntilExpiry(fefo.expiryDate) : 0;
                    healthLabel = `Near-Expiry (${days}d)`;
                    healthClass = 'text-amber-700';
                    HealthIcon = AlertTriangle;
                  }

                  return (
                    <Fragment key={product.id}>
                      <tr
                        className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                        onClick={() => toggleExpand(product.id)}
                      >
                        <td className="py-3 px-4 text-slate-400">
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-display text-sm font-semibold text-slate-900">
                            {product.brandName}{' '}
                            <span className="font-normal text-slate-500">{product.strength}</span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {product.activeIngredient} ·{' '}
                            <span className="font-mono">{product.sku}</span> ·{' '}
                            {product.batches.length} batch(es)
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-800">
                            {product.regulatoryClass}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {product.taxRate > 0 ? '16% VAT' : 'VAT Exempt'}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          <div
                            className={`font-semibold ${
                              metrics.isLowStock ? 'text-red-700' : 'text-slate-900'
                            }`}
                          >
                            {formatStockSummary(metrics.validUnits, product)}
                          </div>
                          {metrics.isLowStock && (
                            <div className="text-[11px] font-medium text-red-700">
                              Low Stock Alert
                            </div>
                          )}
                        </td>
                        <td
                          className="py-3 px-3 text-right tabular-nums"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="number"
                            min="0"
                            aria-label={`Minimum threshold for ${product.brandName}`}
                            value={product.minThreshold}
                            onChange={(e) =>
                              onUpdateThreshold(product.id, Number(e.target.value || 0))
                            }
                            className="w-16 h-7 px-2 text-right font-mono text-xs border border-slate-200 rounded bg-slate-50 focus:bg-white focus:outline-2 focus:outline-teal-600"
                          />
                        </td>
                        <td className="py-3 px-3">
                          <span className={`inline-flex items-center gap-1.5 font-semibold ${healthClass}`}>
                            <HealthIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{healthLabel}</span>
                          </span>
                        </td>
                        {roleMode === 'pharmacist' && (
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                            {fefo ? formatKES(fefo.costPrice) : '—'}
                          </td>
                        )}
                        <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {fefo
                            ? formatKES(fefo.sellingPrice)
                            : formatKES(product.batches[0]?.sellingPrice || 0)}
                        </td>
                        <td
                          className="py-3 px-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => openReceiveModal(product.id)}
                            className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md whitespace-nowrap"
                          >
                            + Add Batch
                          </button>
                        </td>
                      </tr>

                      {/* Expanded Batch Sub-Rows */}
                      {isExpanded && (
                        <tr key={`${product.id}-batches`} className="bg-slate-50/70">
                          <td colSpan={roleMode === 'pharmacist' ? 9 : 8} className="px-6 py-3">
                            <div className="border border-slate-200 bg-white rounded-lg overflow-hidden">
                              <table className="w-full text-left text-xs">
                                <thead>
                                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                                    <th className="py-2 px-3">Batch No.</th>
                                    <th className="py-2 px-3">Supplier</th>
                                    <th className="py-2 px-3">Mfg Date</th>
                                    <th className="py-2 px-3">Expiry Date</th>
                                    <th className="py-2 px-3">Status</th>
                                    <th className="py-2 px-3 text-right">Qty Left</th>
                                    {roleMode === 'pharmacist' && (
                                      <th className="py-2 px-3 text-right">Cost / Pack</th>
                                    )}
                                    <th className="py-2 px-3 text-right">Sell / Pack</th>
                                    <th className="py-2 px-3 text-right">Batch Action</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {product.batches.map((batch) => {
                                    const bStatus = getBatchStatus(batch);
                                    const days = daysUntilExpiry(batch.expiryDate);
                                    return (
                                      <tr key={batch.id}>
                                        <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                                          {batch.batchNumber}
                                        </td>
                                        <td className="py-2 px-3 text-slate-600">
                                          {batch.supplier || '—'}
                                        </td>
                                        <td className="py-2 px-3 tabular-nums text-slate-600">
                                          {formatDate(batch.mfgDate)}
                                        </td>
                                        <td className="py-2 px-3 tabular-nums text-slate-800 font-medium">
                                          {formatDate(batch.expiryDate)}
                                        </td>
                                        <td className="py-2 px-3">
                                          {bStatus === 'expired' ? (
                                            <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                                              <AlertOctagon className="w-3 h-3" aria-hidden="true" />
                                              <span>Expired ({Math.abs(days)}d ago · Blocked)</span>
                                            </span>
                                          ) : bStatus === 'near-expiry' ? (
                                            <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                                              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                              <span>Near-Expiry ({days}d left)</span>
                                            </span>
                                          ) : (
                                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                              <span>Healthy ({days}d)</span>
                                            </span>
                                          )}
                                        </td>
                                        <td className="py-2 px-3 text-right tabular-nums font-semibold">
                                          {batch.quantity} {product.unitShort || 'u'}
                                        </td>
                                        {roleMode === 'pharmacist' && (
                                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                                            {formatKES(batch.costPrice)}
                                          </td>
                                        )}
                                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900">
                                          {formatKES(batch.sellingPrice)}
                                        </td>
                                        <td className="py-2 px-3 text-right">
                                          {batch.quantity > 0 ? (
                                            <button
                                              type="button"
                                              onClick={() => openWriteOffModal(product, batch)}
                                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded"
                                            >
                                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                                              <span>Write Off</span>
                                            </button>
                                          ) : (
                                            <span className="text-[11px] text-slate-400">
                                              Depleted
                                            </span>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Stock Write-Offs Audit Trail */}
      {writeOffs.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Recent Stock Write-Offs &amp; Quarantines
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                  <th className="py-2 pr-3">Timestamp</th>
                  <th className="py-2 px-3">Product</th>
                  <th className="py-2 px-3">Batch No.</th>
                  <th className="py-2 px-3">Reason</th>
                  <th className="py-2 px-3 text-right">Units Written Off</th>
                  {roleMode === 'pharmacist' && (
                    <th className="py-2 px-3 text-right">Cost Loss</th>
                  )}
                  <th className="py-2 pl-3 text-right">Logged By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {writeOffs.map((wo) => (
                  <tr key={wo.id}>
                    <td className="py-2 pr-3 tabular-nums text-slate-600">
                      {formatDateTime(wo.createdAt)}
                    </td>
                    <td className="py-2 px-3 font-medium text-slate-900">{wo.brandName}</td>
                    <td className="py-2 px-3 font-mono text-slate-700">{wo.batchNumber}</td>
                    <td className="py-2 px-3 text-slate-700">{wo.reason}</td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {wo.quantity} {wo.unitLabel}
                    </td>
                    {roleMode === 'pharmacist' && (
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-red-700">
                        {formatKES(wo.costValue)}
                      </td>
                    )}
                    <td className="py-2 pl-3 text-right text-slate-600">{wo.loggedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* RECEIVE SUPPLIER DELIVERY MODAL */}
      {showReceiveModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Receive Supplier Delivery"
        >
          <form
            onSubmit={handleReceiveSubmit}
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-xl overflow-hidden my-auto"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Receive Supplier Delivery (New Batch)
              </h3>
              <button
                type="button"
                onClick={() => setShowReceiveModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setReceiveMode('existing')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                    receiveMode === 'existing'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Restock Existing Drug
                </button>
                <button
                  type="button"
                  onClick={() => setReceiveMode('new')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                    receiveMode === 'new' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Register New Drug SKU
                </button>
              </div>

              {receiveMode === 'existing' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Select Pharmacy Product *
                  </label>
                  <select
                    value={receiveForm.productId}
                    onChange={(e) => {
                      const prod = products.find((p) => p.id === e.target.value);
                      const lastB = prod?.batches[prod.batches.length - 1];
                      setReceiveForm((f) => ({
                        ...f,
                        productId: e.target.value,
                        costPrice: lastB ? String(lastB.costPrice) : f.costPrice,
                        sellingPrice: lastB ? String(lastB.sellingPrice) : f.sellingPrice,
                        supplier: lastB?.supplier || f.supplier,
                      }));
                    }}
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.brandName} ({p.strength}) · {p.packLabel}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Brand Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={receiveForm.brandName}
                      onChange={(e) =>
                        setReceiveForm((f) => ({ ...f, brandName: e.target.value }))
                      }
                      placeholder="e.g. Cetirizine Actavis"
                      className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Generic / Active Ingredient *
                    </label>
                    <input
                      type="text"
                      required
                      value={receiveForm.activeIngredient}
                      onChange={(e) =>
                        setReceiveForm((f) => ({ ...f, activeIngredient: e.target.value }))
                      }
                      placeholder="e.g. Cetirizine Hydrochloride"
                      className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Strength *
                    </label>
                    <input
                      type="text"
                      required
                      value={receiveForm.strength}
                      onChange={(e) =>
                        setReceiveForm((f) => ({ ...f, strength: e.target.value }))
                      }
                      placeholder="e.g. 10mg"
                      className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Regulatory Class
                    </label>
                    <select
                      value={receiveForm.regulatoryClass}
                      onChange={(e) =>
                        setReceiveForm((f) => ({ ...f, regulatoryClass: e.target.value }))
                      }
                      className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="OTC">OTC (Over the Counter)</option>
                      <option value="POM">POM (Prescription Only)</option>
                      <option value="Controlled">Controlled (DDA)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tax Class
                    </label>
                    <select
                      value={receiveForm.taxRate}
                      onChange={(e) => setReceiveForm((f) => ({ ...f, taxRate: e.target.value }))}
                      className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="0">VAT Exempt (0%)</option>
                      <option value="0.16">Standard VAT (16%)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Units per Pack
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={receiveForm.packSize}
                      onChange={(e) =>
                        setReceiveForm((f) => ({ ...f, packSize: e.target.value }))
                      }
                      className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Batch Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={receiveForm.batchNumber}
                    onChange={(e) =>
                      setReceiveForm((f) => ({ ...f, batchNumber: e.target.value }))
                    }
                    placeholder="e.g. BATCH-2608A"
                    className="w-full h-10 px-3 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Supplier / Distributor
                  </label>
                  <input
                    type="text"
                    value={receiveForm.supplier}
                    onChange={(e) => setReceiveForm((f) => ({ ...f, supplier: e.target.value }))}
                    placeholder="e.g. Surgipharm Ltd"
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Manufacturing Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={receiveForm.mfgDate}
                    onChange={(e) => setReceiveForm((f) => ({ ...f, mfgDate: e.target.value }))}
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Expiry Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={receiveForm.expiryDate}
                    onChange={(e) =>
                      setReceiveForm((f) => ({ ...f, expiryDate: e.target.value }))
                    }
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Packs Received *
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={receiveForm.packsReceived}
                    onChange={(e) =>
                      setReceiveForm((f) => ({ ...f, packsReceived: e.target.value }))
                    }
                    className="w-full h-10 px-3 text-sm font-mono border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Cost / Pack *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={receiveForm.costPrice}
                      onChange={(e) =>
                        setReceiveForm((f) => ({ ...f, costPrice: e.target.value }))
                      }
                      className="w-full h-10 px-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Sell / Pack *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={receiveForm.sellingPrice}
                      onChange={(e) =>
                        setReceiveForm((f) => ({ ...f, sellingPrice: e.target.value }))
                      }
                      className="w-full h-10 px-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReceiveModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Save Delivery Batch
              </button>
            </div>
          </form>
        </div>
      )}

      {/* WRITE-OFF MODAL */}
      {writeOffTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Log Stock Write-Off"
        >
          <form
            onSubmit={handleWriteOffSubmit}
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Write Off Batch Stock
              </h3>
              <button
                type="button"
                onClick={() => setWriteOffTarget(null)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
                <div className="font-semibold text-slate-900">
                  {writeOffTarget.product.brandName} ({writeOffTarget.product.strength})
                </div>
                <div className="text-slate-600 font-mono">
                  Batch: {writeOffTarget.batch.batchNumber} · Available:{' '}
                  {writeOffTarget.batch.quantity} {writeOffTarget.product.unitShort || 'units'}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Units to Write Off ({writeOffTarget.product.unitLabel}) *
                </label>
                <input
                  type="number"
                  min="1"
                  max={writeOffTarget.batch.quantity}
                  required
                  value={writeOffForm.quantity}
                  onChange={(e) => setWriteOffForm((f) => ({ ...f, quantity: e.target.value }))}
                  className="w-full h-10 px-3 text-sm font-mono border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Write-Off Reason *
                </label>
                <select
                  value={writeOffForm.reason}
                  onChange={(e) => setWriteOffForm((f) => ({ ...f, reason: e.target.value }))}
                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                >
                  <option value="Expired Stock Quarantine">Expired Stock Quarantine</option>
                  <option value="Damaged / Broken Pack">Damaged / Broken Pack</option>
                  <option value="Manufacturer / PPB Recall">Manufacturer / PPB Recall</option>
                  <option value="Dispensing Spoilage">Dispensing Spoilage</option>
                </select>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWriteOffTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg"
              >
                Confirm Write-Off
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
