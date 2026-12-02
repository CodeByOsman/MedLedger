import { useMemo, useState } from 'react';
import { Download, Search, ShieldAlert } from 'lucide-react';
import { downloadCSV, formatDateTime, getTodayISODate } from '../utils/pharmacyUtils';

export default function PrescriptionLogView({ rxLogs = [] }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('All');

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rxLogs.filter((entry) => {
      if (classFilter !== 'All' && entry.regulatoryClass !== classFilter) return false;
      if (!q) return true;
      return (
        entry.brandName.toLowerCase().includes(q) ||
        entry.activeIngredient.toLowerCase().includes(q) ||
        entry.patientName.toLowerCase().includes(q) ||
        entry.doctorName.toLowerCase().includes(q) ||
        entry.doctorLicense.toLowerCase().includes(q) ||
        entry.receiptNumber.toLowerCase().includes(q) ||
        entry.batchNumber.toLowerCase().includes(q)
      );
    });
  }, [rxLogs, searchQuery, classFilter]);

  const handleExportCSV = () => {
    const headers = [
      'Dispensed Timestamp',
      'Receipt Number',
      'Regulatory Class',
      'Brand Name',
      'Active Ingredient',
      'Strength',
      'Batch Number',
      'Quantity Dispensed',
      'Patient Name',
      'Patient Phone',
      'Prescribing Doctor',
      'Doctor License No',
      'Dosage Instructions',
    ];
    const rows = filteredLogs.map((r) => [
      r.dispensedAt,
      r.receiptNumber,
      r.regulatoryClass,
      r.brandName,
      r.activeIngredient,
      r.strength,
      r.batchNumber,
      r.qtyLabel,
      r.patientName,
      r.patientPhone,
      r.doctorName,
      r.doctorLicense,
      r.dosageInstructions,
    ]);
    downloadCSV(`medledger-rx-controlled-register-${getTodayISODate()}.csv`, headers, rows);
  };

  return (
    <div className="max-w-[1600px] mx-auto px-4 lg:px-6 py-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Prescription &amp; Controlled Drugs Register
          </h1>
          <p className="text-sm text-slate-500">
            Regulatory audit log for Prescription Only (POM) and Controlled (DDA) dispensations.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCSV}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>Export Audit CSV</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {['All', 'POM', 'Controlled'].map((cls) => (
            <button
              key={cls}
              type="button"
              onClick={() => setClassFilter(cls)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                classFilter === cls
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {cls === 'All' ? `All Records (${rxLogs.length})` : cls}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search patient, doctor, license, or drug..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-2 focus:outline-teal-600"
          />
        </div>
      </div>

      {/* Register Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-4">Date &amp; Receipt</th>
                <th className="py-3 px-3">Drug &amp; Batch</th>
                <th className="py-3 px-3">Schedule</th>
                <th className="py-3 px-3">Patient</th>
                <th className="py-3 px-3">Prescriber &amp; License</th>
                <th className="py-3 px-4">Dosage Instructions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    No prescription records match your search criteria.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-slate-900 tabular-nums">
                        {entry.receiptNumber}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {formatDateTime(entry.dispensedAt)}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-display font-semibold text-slate-900">
                        {entry.brandName}{' '}
                        <span className="font-normal text-slate-500">{entry.strength}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {entry.qtyLabel} · Batch{' '}
                        <span className="font-mono text-slate-700">{entry.batchNumber}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {entry.regulatoryClass === 'Controlled' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                          <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Controlled (DDA)</span>
                        </span>
                      ) : (
                        <span className="font-semibold text-amber-800">POM</span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-900">{entry.patientName}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {entry.patientPhone}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-900">{entry.doctorName}</div>
                      <div className="text-[11px] font-mono text-slate-600">
                        {entry.doctorLicense}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-xs">
                      {entry.dosageInstructions}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
