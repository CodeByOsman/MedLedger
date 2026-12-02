import { Printer, X } from 'lucide-react';
import { PHARMACY_PROFILE } from '../data/seedData';
import { formatDate, formatDateTime, formatKES } from '../utils/pharmacyUtils';

export default function ReceiptModal({ sale, onClose }) {
  if (!sale) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Thermal Receipt Preview"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden my-auto">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              80mm Thermal Receipt Preview
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">
              Receipt #{sale.receiptNumber}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Print Receipt</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition-colors"
              aria-label="Close receipt modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 bg-slate-100 flex justify-center max-h-[78vh] overflow-y-auto">
          <div
            id="thermal-receipt-print-area"
            className="w-full max-w-[320px] bg-white border border-slate-300 px-4 py-5 font-mono text-[11px] leading-relaxed text-slate-900 shadow-xs"
          >
            <div className="text-center border-b border-dashed border-slate-400 pb-3 mb-3">
              <div className="text-sm font-semibold tracking-tight uppercase">
                {PHARMACY_PROFILE.name}
              </div>
              <div>{PHARMACY_PROFILE.branch}</div>
              <div>Tel: {PHARMACY_PROFILE.phone}</div>
              <div>PPB License: {PHARMACY_PROFILE.ppbLicense}</div>
              <div>KRA PIN: {PHARMACY_PROFILE.kraPin}</div>
            </div>

            <div className="space-y-0.5 border-b border-dashed border-slate-400 pb-2.5 mb-2.5">
              <div className="flex justify-between">
                <span>Receipt No:</span>
                <span className="font-semibold tabular-nums">{sale.receiptNumber}</span>
              </div>
              <div className="flex justify-between">
                <span>Date:</span>
                <span className="tabular-nums">{formatDateTime(sale.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span>Served By:</span>
                <span>{sale.cashierRole}</span>
              </div>
              <div className="flex justify-between">
                <span>Patient:</span>
                <span className="text-right truncate max-w-[180px]">
                  {sale.customerName || 'Walk-in Customer'}
                </span>
              </div>
            </div>

            <div className="border-b border-dashed border-slate-400 pb-2.5 mb-2.5">
              <div className="flex justify-between font-semibold border-b border-slate-300 pb-1 mb-1.5">
                <span>ITEM / BATCH</span>
                <span>AMOUNT</span>
              </div>
              <div className="space-y-2.5">
                {sale.items.map((item, idx) => (
                  <div key={`${item.productId}-${item.batchId}-${idx}`}>
                    <div className="flex justify-between gap-2 font-semibold">
                      <span>
                        {item.brandName} ({item.strength})
                      </span>
                      <span className="tabular-nums shrink-0">
                        {formatKES(item.lineTotal).replace('KES ', '')}{' '}
                        {item.taxRate > 0 ? 'V' : 'E'}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-600 flex justify-between">
                      <span>
                        {item.qty} x {item.unitLabel} @ {Number(item.unitPrice).toFixed(2)}
                      </span>
                      <span>
                        Bat: {item.batchNumber} (Exp {formatDate(item.expiryDate)})
                      </span>
                    </div>
                    {item.discountAmount > 0 && (
                      <div className="text-[10px] text-slate-700">
                        Discount ({item.discountPct}%): -{formatKES(item.discountAmount)}
                      </div>
                    )}
                    {item.dosageNote && (
                      <div className="mt-1 pl-2 border-l border-slate-400 text-[10px] text-slate-800">
                        Dosage: {item.dosageNote}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1 border-b border-dashed border-slate-400 pb-2.5 mb-2.5">
              <div className="flex justify-between">
                <span>VAT Exempt (E):</span>
                <span className="tabular-nums">{formatKES(sale.exemptSubtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Taxable Net (16%):</span>
                <span className="tabular-nums">{formatKES(sale.taxableNet)}</span>
              </div>
              <div className="flex justify-between">
                <span>VAT (16%):</span>
                <span className="tabular-nums">{formatKES(sale.totalVat)}</span>
              </div>
              {sale.totalDiscount > 0 && (
                <div className="flex justify-between">
                  <span>Total Savings:</span>
                  <span className="tabular-nums">-{formatKES(sale.totalDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between text-xs font-semibold pt-1 border-t border-slate-300">
                <span>GRAND TOTAL:</span>
                <span className="tabular-nums">{formatKES(sale.grandTotal)}</span>
              </div>
            </div>

            <div className="space-y-0.5 border-b border-dashed border-slate-400 pb-2.5 mb-3">
              <div className="font-semibold">Payment ({sale.payment.mode}):</div>
              {sale.payment.cashAmount > 0 && (
                <>
                  <div className="flex justify-between">
                    <span>Cash Paid:</span>
                    <span className="tabular-nums">
                      {formatKES(sale.payment.cashTendered || sale.payment.cashAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Change Due:</span>
                    <span className="tabular-nums">{formatKES(sale.payment.cashChange || 0)}</span>
                  </div>
                </>
              )}
              {sale.payment.mpesaAmount > 0 && (
                <div className="flex justify-between gap-2">
                  <span>M-Pesa ({sale.payment.mpesaRef || 'N/A'}):</span>
                  <span className="tabular-nums">{formatKES(sale.payment.mpesaAmount)}</span>
                </div>
              )}
              {sale.payment.cardAmount > 0 && (
                <div className="flex justify-between gap-2">
                  <span>Card ({sale.payment.cardRef || 'POS'}):</span>
                  <span className="tabular-nums">{formatKES(sale.payment.cardAmount)}</span>
                </div>
              )}
            </div>

            <div className="text-center text-[10px] text-slate-600 space-y-1">
              <div>E = VAT Exempt Pharmaceuticals · V = 16% VAT</div>
              <div>Medicines once dispensed cannot be returned.</div>
              <div className="font-semibold text-slate-800">Get well soon — MedLedger</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
