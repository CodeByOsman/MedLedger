import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Lock,
  Printer,
  TrendingUp,
} from 'lucide-react';
import {
  daysUntilExpiry,
  downloadCSV,
  formatDate,
  formatDateTime,
  formatKES,
  getBatchStatus,
  getProductStockMetrics,
  getTodayISODate,
  roundCurrency,
} from '../utils/pharmacyUtils';

export default function ReportsView({
  sales = [],
  products = [],
  rxLogs = [],
  zReports = [],
  roleMode = 'pharmacist',
  onSaveZReport,
  onSelectReceipt,
}) {
  const [dateScope, setDateScope] = useState('today'); // 'today' | 'all'
  const [openingFloat, setOpeningFloat] = useState('5000');
  const [countedCash, setCountedCash] = useState('');
  const [reconciliationNote, setReconciliationNote] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  const todayISO = getTodayISODate();

  const scopedSales = useMemo(() => {
    if (dateScope === 'all') return sales;
    return sales.filter((s) => {
      if (!s.createdAt) return false;
      const d = new Date(s.createdAt);
      const localDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(d.getDate()).padStart(2, '0')}`;
      return localDate === todayISO;
    });
  }, [sales, dateScope, todayISO]);

  // Financial & Payment Summary
  const financialSummary = useMemo(() => {
    let totalRevenue = 0;
    let totalCost = 0;
    let totalVat = 0;
    let exemptSales = 0;
    let taxableNet = 0;
    let cashSales = 0;
    let mpesaSales = 0;
    let cardSales = 0;

    for (const s of scopedSales) {
      totalRevenue = roundCurrency(totalRevenue + (s.grandTotal || 0));
      totalCost = roundCurrency(totalCost + (s.totalCost || 0));
      totalVat = roundCurrency(totalVat + (s.totalVat || 0));
      exemptSales = roundCurrency(exemptSales + (s.exemptSubtotal || 0));
      taxableNet = roundCurrency(taxableNet + (s.taxableNet || 0));

      cashSales = roundCurrency(cashSales + (s.payment?.cashAmount || 0));
      mpesaSales = roundCurrency(mpesaSales + (s.payment?.mpesaAmount || 0));
      cardSales = roundCurrency(cardSales + (s.payment?.cardAmount || 0));
    }

    const totalNetRevenue = roundCurrency(exemptSales + taxableNet);
    const grossProfit = roundCurrency(totalNetRevenue - totalCost);
    const marginPct = totalNetRevenue > 0 ? roundCurrency((grossProfit / totalNetRevenue) * 100) : 0;

    return {
      txCount: scopedSales.length,
      totalRevenue,
      totalCost,
      totalVat,
      exemptSales,
      taxableNet,
      grossProfit,
      marginPct,
      cashSales,
      mpesaSales,
      cardSales,
    };
  }, [scopedSales]);

  // Cash-in-drawer reconciliation math
  const expectedCashInDrawer = useMemo(() => {
    return roundCurrency(Number(openingFloat || 0) + financialSummary.cashSales);
  }, [openingFloat, financialSummary.cashSales]);

  const cashVariance = useMemo(() => {
    if (countedCash === '') return null;
    return roundCurrency(Number(countedCash) - expectedCashInDrawer);
  }, [countedCash, expectedCashInDrawer]);

  // Top-selling medications & dead/slow stock
  const productAnalytics = useMemo(() => {
    const movementMap = new Map();
    for (const s of sales) {
      for (const item of s.items || []) {
        const prev = movementMap.get(item.productId) || {
          productId: item.productId,
          brandName: item.brandName,
          strength: item.strength,
          unitsSold: 0,
          revenue: 0,
        };
        prev.unitsSold += item.baseUnits || item.qty;
        prev.revenue = roundCurrency(prev.revenue + (item.lineTotal || 0));
        movementMap.set(item.productId, prev);
      }
    }

    const topSelling = Array.from(movementMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    const deadStock = products.filter((p) => {
      const m = getProductStockMetrics(p);
      return m.validUnits > 0 && !movementMap.has(p.id);
    });

    const atRiskBatches = [];
    let totalAtRiskRetail = 0;
    let totalAtRiskCost = 0;

    for (const p of products) {
      for (const b of p.batches) {
        if (b.quantity > 0 && getBatchStatus(b) === 'near-expiry') {
          const packSize = p.packSize || 1;
          const retailVal = roundCurrency((b.quantity / packSize) * b.sellingPrice);
          const costVal = roundCurrency((b.quantity / packSize) * b.costPrice);
          totalAtRiskRetail = roundCurrency(totalAtRiskRetail + retailVal);
          totalAtRiskCost = roundCurrency(totalAtRiskCost + costVal);
          atRiskBatches.push({
            productId: p.id,
            brandName: p.brandName,
            strength: p.strength,
            batchNumber: b.batchNumber,
            expiryDate: b.expiryDate,
            daysLeft: daysUntilExpiry(b.expiryDate),
            quantity: b.quantity,
            unitShort: p.unitShort || 'u',
            retailVal,
            costVal,
          });
        }
      }
    }

    return {
      topSelling,
      maxTopRevenue: topSelling[0]?.revenue || 1,
      deadStock,
      atRiskBatches: atRiskBatches.sort((a, b) => a.daysLeft - b.daysLeft),
      totalAtRiskRetail,
      totalAtRiskCost,
    };
  }, [sales, products]);

  const handleSaveReconciliation = (e) => {
    e.preventDefault();
    if (countedCash === '') return;
    onSaveZReport({
      shiftDate: todayISO,
      txCount: financialSummary.txCount,
      totalRevenue: financialSummary.totalRevenue,
      cashSales: financialSummary.cashSales,
      mpesaSales: financialSummary.mpesaSales,
      cardSales: financialSummary.cardSales,
      openingFloat: roundCurrency(Number(openingFloat || 0)),
      expectedCash: expectedCashInDrawer,
      countedCash: roundCurrency(Number(countedCash)),
      variance: cashVariance || 0,
      note: reconciliationNote.trim(),
      closedBy: roleMode === 'pharmacist' ? 'Pharmacist' : 'Cashier',
    });
    setSavedNotice('Shift Z-Report logged and reconciled.');
    setTimeout(() => setSavedNotice(''), 3500);
  };

  const handleExportRxAuditCSV = () => {
    const headers = [
      'Dispensed Timestamp',
      'Receipt Number',
      'Class',
      'Drug',
      'Strength',
      'Batch',
      'Qty',
      'Patient',
      'Phone',
      'Doctor',
      'License',
      'Dosage',
    ];
    const rows = rxLogs.map((r) => [
      r.dispensedAt,
      r.receiptNumber,
      r.regulatoryClass,
      r.brandName,
      r.strength,
      r.batchNumber,
      r.qtyLabel,
      r.patientName,
      r.patientPhone,
      r.doctorName,
      r.doctorLicense,
      r.dosageInstructions,
    ]);
    downloadCSV(`medledger-rx-audit-${todayISO}.csv`, headers, rows);
  };

  const handleExportSalesCSV = () => {
    const headers = [
      'Receipt Number',
      'Timestamp',
      'Customer',
      'Payment Mode',
      'Cash',
      'M-Pesa',
      'Card',
      'Exempt Subtotal',
      'Taxable Net',
      'VAT 16%',
      'Grand Total',
    ];
    const rows = scopedSales.map((s) => [
      s.receiptNumber,
      s.createdAt,
      s.customerName,
      s.payment?.mode,
      s.payment?.cashAmount || 0,
      s.payment?.mpesaAmount || 0,
      s.payment?.cardAmount || 0,
      s.exemptSubtotal,
      s.taxableNet,
      s.totalVat,
      s.grandTotal,
    ]);
    downloadCSV(`medledger-sales-zreport-${todayISO}.csv`, headers, rows);
  };

  return (
    <div className="max-w-[1600px] mx-auto px-4 lg:px-6 py-5 space-y-5">
      {/* Header & Exports */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            End-of-Day Reconciliation &amp; Pharmacy Analytics
          </h1>
          <p className="text-sm text-slate-500">
            Shift Z-Report, cash-in-drawer verification, expiry exposure, and compliance exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 bg-slate-100 border border-slate-200 rounded-lg">
            <button
              type="button"
              onClick={() => setDateScope('today')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                dateScope === 'today' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Today&apos;s Shift
            </button>
            <button
              type="button"
              onClick={() => setDateScope('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                dateScope === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              All Recorded
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportSalesCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sales CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportRxAuditCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Rx Register CSV</span>
          </button>
        </div>
      </div>

      {/* Z-Report Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total Shift Revenue</div>
          <div className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {formatKES(financialSummary.totalRevenue)}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {financialSummary.txCount} completed transaction(s)
          </div>
        </div>

        {roleMode === 'pharmacist' ? (
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Gross Profit Margin</div>
            <div className="font-display text-2xl font-bold text-teal-800 tabular-nums mt-1">
              {formatKES(financialSummary.grossProfit)}
            </div>
            <div className="text-xs text-slate-500 mt-1 tabular-nums">
              {financialSummary.marginPct}% net margin · COGS {formatKES(financialSummary.totalCost)}
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Profit Margin</span>
            </div>
            <div className="text-sm font-medium text-slate-500 mt-2">
              Restricted in Cashier Mode
            </div>
            <div className="text-xs text-slate-400 mt-1">
              Switch to Pharmacist Mode to view COGS &amp; profit margins.
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Tax Breakdown (KRA)</div>
          <div className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {formatKES(financialSummary.totalVat)}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            Exempt: {formatKES(financialSummary.exemptSales)} · Taxable Net:{' '}
            {formatKES(financialSummary.taxableNet)}
          </div>
        </div>

        <div className="bg-white border border-amber-200 rounded-xl p-4">
          <div className="text-xs font-medium text-amber-800 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>90-Day Expiry Risk Value</span>
          </div>
          <div className="font-display text-2xl font-bold text-amber-800 tabular-nums mt-1">
            {formatKES(productAnalytics.totalAtRiskRetail)}
          </div>
          <div className="text-xs text-amber-700 mt-1 tabular-nums">
            {productAnalytics.atRiskBatches.length} batch(es) at risk
            {roleMode === 'pharmacist'
              ? ` · Cost: ${formatKES(productAnalytics.totalAtRiskCost)}`
              : ''}
          </div>
        </div>
      </div>

      {/* Payment Breakdown + Cash Drawer Reconciliation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Payment Method Breakdown */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Payment Channel Breakdown
            </h2>
            <p className="text-xs text-slate-500">
              Split payments are allocated proportionally to each tender channel.
            </p>
          </div>

          <div className="space-y-3">
            {[
              {
                label: 'Cash Drawer',
                amount: financialSummary.cashSales,
                barClass: 'bg-teal-700',
              },
              {
                label: 'M-Pesa / Mobile Money',
                amount: financialSummary.mpesaSales,
                barClass: 'bg-emerald-600',
              },
              {
                label: 'Card Terminal',
                amount: financialSummary.cardSales,
                barClass: 'bg-slate-700',
              },
            ].map((channel) => {
              const pct =
                financialSummary.totalRevenue > 0
                  ? Math.round((channel.amount / financialSummary.totalRevenue) * 100)
                  : 0;
              return (
                <div key={channel.label} className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700">{channel.label}</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatKES(channel.amount)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${channel.barClass} rounded-full transition-all`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Recent Shift Transactions */}
          <div className="pt-3 border-t border-slate-200">
            <h3 className="text-xs font-semibold text-slate-700 mb-2">
              Recent Shift Receipts (Click to Reprint)
            </h3>
            {scopedSales.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">No transactions recorded in this period.</p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
                {scopedSales.map((sale) => (
                  <div
                    key={sale.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-slate-900">
                        {sale.receiptNumber}
                      </span>
                      <span className="text-slate-500 ml-2">
                        {sale.customerName} · {sale.payment?.mode}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold tabular-nums text-slate-900">
                        {formatKES(sale.grandTotal)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectReceipt(sale)}
                        className="p-1 text-teal-700 hover:bg-teal-50 rounded"
                        title="Preview / Reprint 80mm Receipt"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Cash-in-Drawer Reconciliation */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Cash-in-Drawer Reconciliation (Z-Report)
            </h2>
            <p className="text-xs text-slate-500">
              Compare physical till count against opening float plus cash sales.
            </p>
          </div>

          <form onSubmit={handleSaveReconciliation} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Opening Cash Float (KES)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={openingFloat}
                  onChange={(e) => setOpeningFloat(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Actual Counted Cash (KES) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={countedCash}
                  onChange={(e) => setCountedCash(e.target.value)}
                  placeholder={String(expectedCashInDrawer)}
                  className="w-full h-10 px-3 text-sm font-mono border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                />
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Opening Float + Cash Sales ({formatKES(financialSummary.cashSales)})</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatKES(expectedCashInDrawer)}
                </span>
              </div>
              <div className="flex justify-between items-center pt-1.5 border-t border-slate-200">
                <span className="font-semibold text-slate-800">Drawer Variance</span>
                {cashVariance === null ? (
                  <span className="text-slate-400">Enter counted cash</span>
                ) : Math.abs(cashVariance) < 0.01 ? (
                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Balanced (KES 0.00)</span>
                  </span>
                ) : (
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      cashVariance > 0 ? 'text-amber-700' : 'text-red-700'
                    }`}
                  >
                    {cashVariance > 0 ? 'OVER ' : 'SHORT '}
                    {formatKES(Math.abs(cashVariance))}
                  </span>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Shift Handover Notes
              </label>
              <input
                type="text"
                value={reconciliationNote}
                onChange={(e) => setReconciliationNote(e.target.value)}
                placeholder="e.g. M-Pesa till settled, drawer sealed by lead pharmacist"
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
              />
            </div>

            {savedNotice && (
              <div className="p-2.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                {savedNotice}
              </div>
            )}

            <button
              type="submit"
              className="w-full h-10 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
            >
              Close &amp; Record Shift Z-Report
            </button>
          </form>

          {zReports.length > 0 && (
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <div className="text-xs font-semibold text-slate-700">Saved Shift Closures</div>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {zReports.map((z) => (
                  <div
                    key={z.id}
                    className="text-[11px] flex justify-between items-center py-1 border-b border-slate-100 last:border-0"
                  >
                    <span className="text-slate-600 tabular-nums">
                      {formatDateTime(z.closedAt)} · {z.closedBy}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      Rev {formatKES(z.totalRevenue)} · Var {formatKES(z.variance)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Pharmacy KPIs: Top Sellers, Dead Stock, 90-Day Expiry Risk */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-teal-700" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Top-Selling Medications
            </h2>
          </div>
          {productAnalytics.topSelling.length === 0 ? (
            <p className="text-xs text-slate-500">No sales recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {productAnalytics.topSelling.map((item) => {
                const widthPct = Math.round(
                  (item.revenue / productAnalytics.maxTopRevenue) * 100
                );
                return (
                  <div key={item.productId} className="space-y-1 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="font-medium text-slate-900 truncate">
                        {item.brandName} ({item.strength})
                      </span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                        {formatKES(item.revenue)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-600 rounded-full"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                      <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                        {item.unitsSold} units
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Dead / Slow-Moving Stock ({productAnalytics.deadStock.length})
          </h2>
          <p className="text-xs text-slate-500">
            In-stock products with zero movement across recorded shift transactions.
          </p>
          <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
            {productAnalytics.deadStock.slice(0, 8).map((p) => {
              const m = getProductStockMetrics(p);
              return (
                <div key={p.id} className="py-2 flex justify-between items-center text-xs gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate">{p.brandName}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {p.activeIngredient}
                    </div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <div className="font-semibold text-slate-700">
                      {m.validUnits} {p.unitShort}
                    </div>
                    <div className="text-[11px] text-slate-500">Min: {p.minThreshold}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Near-Expiry Exposure (&le; 90 Days)
          </h2>
          <p className="text-xs text-slate-500">
            Prioritize via FEFO or apply 15% clearance discount in POS.
          </p>
          {productAnalytics.atRiskBatches.length === 0 ? (
            <p className="text-xs text-emerald-700 font-medium py-4">
              Zero batches expiring within the next 90 days.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {productAnalytics.atRiskBatches.map((b) => (
                <div
                  key={`${b.productId}-${b.batchNumber}`}
                  className="py-2.5 flex justify-between items-start text-xs gap-2"
                >
                  <div>
                    <div className="font-medium text-slate-900">
                      {b.brandName} <span className="text-slate-500">{b.strength}</span>
                    </div>
                    <div className="text-[11px] font-mono text-amber-800">
                      {b.batchNumber} · Exp {formatDate(b.expiryDate)} ({b.daysLeft}d)
                    </div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <div className="font-mono font-semibold text-slate-900">
                      {formatKES(b.retailVal)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {b.quantity} {b.unitShort}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
