import { useEffect, useMemo, useState } from 'react';
import InventoryView from './components/InventoryView';
import POSView from './components/POSView';
import PrescriptionLogView from './components/PrescriptionLogView';
import ReceiptModal from './components/ReceiptModal';
import ReportsView from './components/ReportsView';
import TopNav from './components/TopNav';
import {
  INITIAL_CUSTOMERS,
  INITIAL_PRODUCTS,
  INITIAL_RX_LOGS,
  INITIAL_SALES,
  INITIAL_WRITEOFFS,
} from './data/seedData';
import { getProductStockMetrics, roundCurrency } from './utils/pharmacyUtils';

const STORAGE_KEYS = {
  products: 'medledger_products_v1',
  customers: 'medledger_customers_v1',
  sales: 'medledger_sales_v1',
  rxLogs: 'medledger_rxlogs_v1',
  writeOffs: 'medledger_writeoffs_v1',
  zReports: 'medledger_zreports_v1',
  roleMode: 'medledger_rolemode_v1',
};

function loadFromStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState('pos');
  const [inventoryInitialFilter, setInventoryInitialFilter] = useState('all');
  const [roleMode, setRoleMode] = useState(() =>
    loadFromStorage(STORAGE_KEYS.roleMode, 'pharmacist')
  );

  const [products, setProducts] = useState(() =>
    loadFromStorage(STORAGE_KEYS.products, INITIAL_PRODUCTS)
  );
  const [customers, setCustomers] = useState(() =>
    loadFromStorage(STORAGE_KEYS.customers, INITIAL_CUSTOMERS)
  );
  const [sales, setSales] = useState(() =>
    loadFromStorage(STORAGE_KEYS.sales, INITIAL_SALES)
  );
  const [rxLogs, setRxLogs] = useState(() =>
    loadFromStorage(STORAGE_KEYS.rxLogs, INITIAL_RX_LOGS)
  );
  const [writeOffs, setWriteOffs] = useState(() =>
    loadFromStorage(STORAGE_KEYS.writeOffs, INITIAL_WRITEOFFS)
  );
  const [zReports, setZReports] = useState(() =>
    loadFromStorage(STORAGE_KEYS.zReports, [])
  );

  const [activeReceiptSale, setActiveReceiptSale] = useState(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.products, JSON.stringify(products));
  }, [products]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.customers, JSON.stringify(customers));
  }, [customers]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.sales, JSON.stringify(sales));
  }, [sales]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.rxLogs, JSON.stringify(rxLogs));
  }, [rxLogs]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.writeOffs, JSON.stringify(writeOffs));
  }, [writeOffs]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.zReports, JSON.stringify(zReports));
  }, [zReports]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.roleMode, JSON.stringify(roleMode));
  }, [roleMode]);

  // Live TopNav Indicators
  const { nearExpiryCount, lowStockCount } = useMemo(() => {
    let nearExp = 0;
    let lowStk = 0;
    for (const p of products) {
      const m = getProductStockMetrics(p);
      nearExp += m.nearExpiryBatches;
      if (m.isLowStock) lowStk += 1;
    }
    return { nearExpiryCount: nearExp, lowStockCount: lowStk };
  }, [products]);

  const handleJumpToInventoryFilter = (filterKey) => {
    setInventoryInitialFilter(filterKey);
    setActiveTab('inventory');
  };

  const handleAddCustomer = (customerData) => {
    const newCustomer = {
      id: `cust-${Date.now()}`,
      ...customerData,
    };
    setCustomers((prev) => [newCustomer, ...prev]);
    return newCustomer;
  };

  const handleCompleteSale = (salePayload) => {
    const receiptNumber = `ML-${new Date().getFullYear()}-${String(sales.length + 414).padStart(
      4,
      '0'
    )}`;
    const nowISO = new Date().toISOString();

    const completedSale = {
      id: `sale-${Date.now()}`,
      receiptNumber,
      createdAt: nowISO,
      cashierRole: roleMode === 'pharmacist' ? 'Pharmacist' : 'Cashier',
      ...salePayload,
    };

    // 1. Deduct sold baseUnits from selected batches
    setProducts((prevProducts) =>
      prevProducts.map((product) => {
        const matchingItems = salePayload.items.filter(
          (item) => item.productId === product.id
        );
        if (matchingItems.length === 0) return product;

        return {
          ...product,
          batches: product.batches.map((batch) => {
            const deducted = matchingItems
              .filter((item) => item.batchId === batch.id)
              .reduce((sum, item) => sum + item.baseUnits, 0);
            if (deducted <= 0) return batch;
            return {
              ...batch,
              quantity: Math.max(0, batch.quantity - deducted),
            };
          }),
        };
      })
    );

    // 2. Append Prescription / Controlled drug entries to compliance log
    const newRxEntries = salePayload.items
      .filter((item) => item.regulatoryClass === 'POM' || item.regulatoryClass === 'Controlled')
      .map((item, idx) => ({
        id: `rx-${Date.now()}-${idx}`,
        receiptNumber,
        dispensedAt: nowISO,
        productId: item.productId,
        brandName: item.brandName,
        activeIngredient: item.activeIngredient,
        strength: item.strength,
        regulatoryClass: item.regulatoryClass,
        batchNumber: item.batchNumber,
        qtyLabel: `${item.qty} × ${item.unitLabel}`,
        patientName: item.rxDetails?.patientName || salePayload.customerName,
        patientPhone: item.rxDetails?.patientPhone || salePayload.customerPhone || '—',
        doctorName: item.rxDetails?.doctorName || 'Prescriber On File',
        doctorLicense: item.rxDetails?.doctorLicense || '—',
        dosageInstructions: item.rxDetails?.dosageInstructions || item.dosageNote || 'As directed',
      }));

    if (newRxEntries.length > 0) {
      setRxLogs((prev) => [...newRxEntries, ...prev]);
    }

    // 3. Save sale & show 80mm thermal receipt
    setSales((prev) => [completedSale, ...prev]);
    setActiveReceiptSale(completedSale);
  };

  const handleReceiveDelivery = (payload) => {
    const newBatch = {
      id: `bat-${Date.now()}`,
      ...payload.batch,
    };

    if (payload.isNewProduct) {
      const newProduct = {
        id: `prod-${Date.now()}`,
        ...payload.product,
        batches: [newBatch],
      };
      setProducts((prev) => [newProduct, ...prev]);
    } else {
      setProducts((prev) =>
        prev.map((p) =>
          p.id === payload.productId ? { ...p, batches: [...p.batches, newBatch] } : p
        )
      );
    }
  };

  const handleWriteOffStock = ({ productId, batchId, quantity, reason, loggedBy }) => {
    const targetProduct = products.find((p) => p.id === productId);
    const targetBatch = targetProduct?.batches.find((b) => b.id === batchId);
    if (!targetProduct || !targetBatch) return;

    const packSize = targetProduct.packSize || 1;
    const costValue = roundCurrency((quantity / packSize) * targetBatch.costPrice);

    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId
          ? {
              ...p,
              batches: p.batches.map((b) =>
                b.id === batchId ? { ...b, quantity: Math.max(0, b.quantity - quantity) } : b
              ),
            }
          : p
      )
    );

    const writeOffRecord = {
      id: `wo-${Date.now()}`,
      createdAt: new Date().toISOString(),
      productId,
      brandName: targetProduct.brandName,
      batchNumber: targetBatch.batchNumber,
      quantity,
      unitLabel: targetProduct.unitLabel || 'unit',
      reason,
      costValue,
      loggedBy,
    };

    setWriteOffs((prev) => [writeOffRecord, ...prev]);
  };

  const handleUpdateThreshold = (productId, minThreshold) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, minThreshold } : p))
    );
  };

  const handleSaveZReport = (reportData) => {
    const entry = {
      id: `zrep-${Date.now()}`,
      closedAt: new Date().toISOString(),
      ...reportData,
    };
    setZReports((prev) => [entry, ...prev]);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <TopNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === 'inventory') setInventoryInitialFilter('all');
          setActiveTab(tab);
        }}
        nearExpiryCount={nearExpiryCount}
        lowStockCount={lowStockCount}
        roleMode={roleMode}
        onToggleRoleMode={setRoleMode}
        onJumpToInventoryFilter={handleJumpToInventoryFilter}
      />

      <main className="flex-1">
        {activeTab === 'pos' && (
          <POSView
            products={products}
            customers={customers}
            roleMode={roleMode}
            onAddCustomer={handleAddCustomer}
            onCompleteSale={handleCompleteSale}
          />
        )}

        {activeTab === 'inventory' && (
          <InventoryView
            key={inventoryInitialFilter}
            products={products}
            writeOffs={writeOffs}
            roleMode={roleMode}
            initialFilter={inventoryInitialFilter}
            onReceiveDelivery={handleReceiveDelivery}
            onWriteOffStock={handleWriteOffStock}
            onUpdateThreshold={handleUpdateThreshold}
          />
        )}

        {activeTab === 'rx-log' && <PrescriptionLogView rxLogs={rxLogs} />}

        {activeTab === 'reports' && (
          <ReportsView
            sales={sales}
            products={products}
            rxLogs={rxLogs}
            zReports={zReports}
            roleMode={roleMode}
            onSaveZReport={handleSaveZReport}
            onSelectReceipt={(sale) => setActiveReceiptSale(sale)}
          />
        )}
      </main>

      <ReceiptModal
        sale={activeReceiptSale}
        onClose={() => setActiveReceiptSale(null)}
      />
    </div>
  );
}
