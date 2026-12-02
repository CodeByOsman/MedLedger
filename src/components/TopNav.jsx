import {
  AlertTriangle,
  ClipboardList,
  FileBarChart2,
  Package,
  ShieldCheck,
  ShoppingCart,
  UserCheck,
} from 'lucide-react';

export default function TopNav({
  activeTab = 'pos',
  onSelectTab,
  nearExpiryCount = 0,
  lowStockCount = 0,
  roleMode = 'pharmacist',
  onToggleRoleMode,
  onJumpToInventoryFilter,
}) {
  const navItems = [
    { id: 'pos', label: 'POS Terminal', icon: ShoppingCart },
    { id: 'inventory', label: 'Inventory', icon: Package },
    { id: 'rx-log', label: 'Rx Register', icon: ClipboardList },
    { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="max-w-[1600px] mx-auto px-4 lg:px-6 h-16 flex items-center justify-between gap-4 lg:gap-8">
        <button
          type="button"
          onClick={() => onSelectTab('pos')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-600 rounded-md"
        >
          <span className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
            <svg
              viewBox="0 0 24 24"
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            MedLedger
          </span>
        </button>

        <nav className="flex items-center gap-1 sm:gap-2 overflow-x-auto" aria-label="Primary">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-600 ${
                  isActive
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden xl:flex items-center gap-4 pr-3 border-r border-slate-200 text-xs font-medium">
            <button
              type="button"
              onClick={() => onJumpToInventoryFilter('near-expiry')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-teal-600 rounded ${
                nearExpiryCount > 0 ? 'text-amber-700' : 'text-slate-500'
              }`}
              title="View batches expiring within 90 days"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">Near-Expiry: {nearExpiryCount}</span>
            </button>

            <button
              type="button"
              onClick={() => onJumpToInventoryFilter('low-stock')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-teal-600 rounded ${
                lowStockCount > 0 ? 'text-red-700' : 'text-slate-500'
              }`}
              title="View low-stock items below threshold"
            >
              <Package className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">Low Stock: {lowStockCount}</span>
            </button>
          </div>

          <div
            className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg shrink-0"
            role="group"
            aria-label="Workspace Permission Mode"
          >
            <button
              type="button"
              onClick={() => onToggleRoleMode('pharmacist')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                roleMode === 'pharmacist'
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Pharmacist</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleRoleMode('cashier')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                roleMode === 'cashier'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Cashier</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
