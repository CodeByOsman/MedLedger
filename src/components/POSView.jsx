import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeftRight,
  Barcode,
  CheckCircle2,
  CreditCard,
  FileText,
  Minus,
  Plus,
  Search,
  ShieldAlert,
  Smartphone,
  Split,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { PHARMACY_PROFILE } from '../data/seedData';
import {
  calculateCartItemTotals,
  checkAllergyConflict,
  daysUntilExpiry,
  findGenericSubstitutes,
  formatDate,
  formatKES,
  formatStockSummary,
  getBatchStatus,
  getProductStockMetrics,
  getUnitSellingPrice,
  getValidBatches,
  roundCurrency,
  selectFefoBatch,
} from '../utils/pharmacyUtils';

const DOSAGE_PRESETS = [
  '1 tablet twice daily (BD) after meals',
  '1 tablet three times daily (TDS) for 5 days',
  '1 tablet once daily (OD) in the morning',
  '1 capsule every 8 hours for 7 days',
  'Take strictly as directed by prescriber',
];

export default function POSView({
  products = [],
  customers = [],
  roleMode = 'pharmacist',
  onAddCustomer,
  onCompleteSale,
}) {
  const searchInputRef = useRef(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [cart, setCart] = useState([]);
  const [scanFeedback, setScanFeedback] = useState('');

  // Inline modals
  const [rxModalItemKey, setRxModalItemKey] = useState(null);
  const [rxForm, setRxForm] = useState({
    patientName: '',
    patientPhone: '',
    doctorName: '',
    doctorLicense: '',
    dosageInstructions: '',
    applyToAllRx: true,
  });

  const [altModalProductId, setAltModalProductId] = useState(null);
  const [altTargetCartKey, setAltTargetCartKey] = useState(null);

  const [showNewCustomerModal, setShowNewCustomerModal] = useState(false);
  const [newCustomerForm, setNewCustomerForm] = useState({
    name: '',
    phone: '',
    allergiesText: '',
    notes: '',
  });

  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [cashTendered, setCashTendered] = useState('');
  const [mpesaChannel, setMpesaChannel] = useState(`Till ${PHARMACY_PROFILE.tillNumber}`);
  const [mpesaRef, setMpesaRef] = useState('');
  const [cardRef, setCardRef] = useState('');
  const [splitCash, setSplitCash] = useState('');
  const [splitMpesa, setSplitMpesa] = useState('');
  const [splitCard, setSplitCard] = useState('');
  const [paymentError, setPaymentError] = useState('');

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category)));
    return ['All', ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.brandName.toLowerCase().includes(q) ||
        p.activeIngredient.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, selectedCategory]);

  // Compute cart lines with resolved product, batch, totals, and allergy conflict
  const enrichedCart = useMemo(() => {
    return cart
      .map((item) => {
        const product = products.find((p) => p.id === item.productId);
        if (!product) return null;
        const validBatches = getValidBatches(product.batches);
        const batch =
          validBatches.find((b) => b.id === item.batchId) || selectFefoBatch(product.batches);
        const totals = calculateCartItemTotals(product, batch, item);
        const allergyConflict = checkAllergyConflict(product, selectedCustomer);
        const requiresRx =
          product.regulatoryClass === 'POM' || product.regulatoryClass === 'Controlled';
        const rxComplete = Boolean(
          !requiresRx ||
            (item.rxDetails?.patientName?.trim() &&
              item.rxDetails?.patientPhone?.trim() &&
              item.rxDetails?.doctorName?.trim() &&
              item.rxDetails?.doctorLicense?.trim() &&
              item.rxDetails?.dosageInstructions?.trim())
        );

        return {
          ...item,
          product,
          batch,
          validBatches,
          totals,
          allergyConflict,
          requiresRx,
          rxComplete,
        };
      })
      .filter(Boolean);
  }, [cart, products, selectedCustomer]);

  const cartSummary = useMemo(() => {
    let exemptSubtotal = 0;
    let taxableNet = 0;
    let totalVat = 0;
    let totalDiscount = 0;
    let grandTotal = 0;
    let totalCost = 0;
    let allergyCount = 0;
    let missingRxCount = 0;

    for (const line of enrichedCart) {
      if (line.product.taxRate > 0) {
        taxableNet = roundCurrency(taxableNet + line.totals.netAmount);
        totalVat = roundCurrency(totalVat + line.totals.vatAmount);
      } else {
        exemptSubtotal = roundCurrency(exemptSubtotal + line.totals.netAmount);
      }
      totalDiscount = roundCurrency(totalDiscount + line.totals.discountAmount);
      grandTotal = roundCurrency(grandTotal + line.totals.lineTotal);
      totalCost = roundCurrency(totalCost + line.totals.lineCost);
      if (line.allergyConflict) allergyCount += 1;
      if (!line.rxComplete) missingRxCount += 1;
    }

    const totalNet = roundCurrency(exemptSubtotal + taxableNet);
    const totalProfit = roundCurrency(totalNet - totalCost);
    const marginPct = totalNet > 0 ? roundCurrency((totalProfit / totalNet) * 100) : 0;

    return {
      exemptSubtotal,
      taxableNet,
      totalVat,
      totalDiscount,
      grandTotal,
      totalCost,
      totalProfit,
      marginPct,
      allergyCount,
      missingRxCount,
    };
  }, [enrichedCart]);

  // Keyboard shortcuts: F2 focuses search, F9 opens checkout
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (enrichedCart.length > 0 && !showCheckoutModal && !rxModalItemKey) {
          handleInitiateCheckout();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const openRxModalForLine = (lineOrKey, product, existingRx) => {
    const key = typeof lineOrKey === 'string' ? lineOrKey : lineOrKey.key;
    const defaultPatientName = existingRx?.patientName || selectedCustomer?.name || '';
    const defaultPatientPhone = existingRx?.patientPhone || selectedCustomer?.phone || '';

    // Pre-fill doctor details if another Rx item in cart already has them
    const otherRxLine = cart.find((c) => c.rxDetails?.doctorName);
    setRxForm({
      patientName: defaultPatientName,
      patientPhone: defaultPatientPhone,
      doctorName: existingRx?.doctorName || otherRxLine?.rxDetails?.doctorName || '',
      doctorLicense: existingRx?.doctorLicense || otherRxLine?.rxDetails?.doctorLicense || '',
      dosageInstructions:
        existingRx?.dosageInstructions ||
        (product?.regulatoryClass === 'Controlled'
          ? '1 tablet every 6-8 hours PRN pain (Max 8/24h)'
          : '1 tablet twice daily (BD) for 5 days'),
      applyToAllRx: true,
    });
    setRxModalItemKey(key);
  };

  const handleAddProductToCart = (product) => {
    const fefoBatch = selectFefoBatch(product.batches);
    if (!fefoBatch) {
      setScanFeedback(`${product.brandName} has no non-expired stock available.`);
      setTimeout(() => setScanFeedback(''), 3000);
      return;
    }

    const defaultMode = 'pack';
    const unitsNeeded = product.packSize > fefoBatch.quantity ? 1 : product.packSize;
    const actualMode = product.packSize > fefoBatch.quantity ? 'unit' : defaultMode;
    const existingIndex = cart.findIndex(
      (c) => c.productId === product.id && c.batchId === fefoBatch.id && c.saleMode === actualMode
    );

    const requiresRx =
      product.regulatoryClass === 'POM' || product.regulatoryClass === 'Controlled';

    if (existingIndex >= 0) {
      const target = cart[existingIndex];
      const nextQty = target.qty + 1;
      const nextBaseUnits = actualMode === 'pack' ? nextQty * product.packSize : nextQty;
      if (nextBaseUnits > fefoBatch.quantity) {
        setScanFeedback(
          `Batch ${fefoBatch.batchNumber} only has ${fefoBatch.quantity} ${product.unitShort || 'units'} remaining.`
        );
        setTimeout(() => setScanFeedback(''), 3000);
        return;
      }
      setCart((prev) =>
        prev.map((item, idx) => (idx === existingIndex ? { ...item, qty: nextQty } : item))
      );
      return;
    }

    const newKey = `${product.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const prefilledRx =
      requiresRx && selectedCustomer
        ? {
            patientName: selectedCustomer.name,
            patientPhone: selectedCustomer.phone,
            doctorName: '',
            doctorLicense: '',
            dosageInstructions: '',
          }
        : null;

    const newItem = {
      key: newKey,
      productId: product.id,
      batchId: fefoBatch.id,
      saleMode: actualMode,
      qty: 1,
      discountPct: getBatchStatus(fefoBatch) === 'near-expiry' ? 0 : 0,
      rxDetails: prefilledRx,
    };

    setCart((prev) => [...prev, newItem]);

    if (requiresRx) {
      openRxModalForLine(newKey, product, prefilledRx);
    }
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const exactMatch = products.find(
        (p) => p.barcode.toLowerCase() === q || p.sku.toLowerCase() === q
      );
      if (exactMatch) {
        e.preventDefault();
        handleAddProductToCart(exactMatch);
        setSearchQuery('');
        setScanFeedback(`Scanned: ${exactMatch.brandName} (${exactMatch.sku})`);
        setTimeout(() => setScanFeedback(''), 2500);
      } else if (filteredProducts.length === 1) {
        e.preventDefault();
        handleAddProductToCart(filteredProducts[0]);
        setSearchQuery('');
      }
    }
  };

  const handleSimulateBarcodeScan = (barcode) => {
    const product = products.find((p) => p.barcode === barcode);
    if (!product) return;
    handleAddProductToCart(product);
    setScanFeedback(`Barcode ${barcode} → Added ${product.brandName}`);
    setTimeout(() => setScanFeedback(''), 2500);
  };

  const updateCartItem = (key, updater) => {
    setCart((prev) => prev.map((item) => (item.key === key ? updater(item) : item)));
  };

  const removeCartItem = (key) => {
    setCart((prev) => prev.filter((item) => item.key !== key));
  };

  const handleQtyChange = (line, delta) => {
    const nextQty = line.qty + delta;
    if (nextQty <= 0) {
      removeCartItem(line.key);
      return;
    }
    const baseUnits =
      line.saleMode === 'pack' ? nextQty * (line.product.packSize || 1) : nextQty;
    if (baseUnits > (line.batch?.quantity || 0)) {
      setScanFeedback(
        `Max available in batch ${line.batch?.batchNumber} is ${line.batch?.quantity} ${line.product.unitShort || 'units'}.`
      );
      setTimeout(() => setScanFeedback(''), 2500);
      return;
    }
    updateCartItem(line.key, (item) => ({ ...item, qty: nextQty }));
  };

  const handleModeSwitch = (line, nextMode) => {
    if (line.saleMode === nextMode) return;
    const maxUnits = line.batch?.quantity || 0;
    const packSize = line.product.packSize || 1;

    if (nextMode === 'pack') {
      const nextQty = Math.max(1, Math.floor(line.qty / packSize) || 1);
      if (nextQty * packSize > maxUnits) {
        setScanFeedback(
          `Not enough units in batch ${line.batch?.batchNumber} for a full ${line.product.packLabel}.`
        );
        setTimeout(() => setScanFeedback(''), 2500);
        return;
      }
      updateCartItem(line.key, (item) => ({ ...item, saleMode: 'pack', qty: nextQty }));
    } else {
      const nextQty = Math.min(maxUnits, line.qty * packSize);
      updateCartItem(line.key, (item) => ({ ...item, saleMode: 'unit', qty: nextQty }));
    }
  };

  const handleBatchSwitch = (line, newBatchId) => {
    const targetBatch = line.validBatches.find((b) => b.id === newBatchId);
    if (!targetBatch) return;
    const packSize = line.product.packSize || 1;
    let nextMode = line.saleMode;
    let nextQty = line.qty;

    if (nextMode === 'pack' && nextQty * packSize > targetBatch.quantity) {
      const maxPacks = Math.floor(targetBatch.quantity / packSize);
      if (maxPacks >= 1) {
        nextQty = maxPacks;
      } else {
        nextMode = 'unit';
        nextQty = Math.min(nextQty, targetBatch.quantity);
      }
    } else if (nextMode === 'unit' && nextQty > targetBatch.quantity) {
      nextQty = targetBatch.quantity;
    }

    updateCartItem(line.key, (item) => ({
      ...item,
      batchId: newBatchId,
      saleMode: nextMode,
      qty: Math.max(1, nextQty),
    }));
  };

  const handleSaveRxDetails = (e) => {
    e.preventDefault();
    if (
      !rxForm.patientName.trim() ||
      !rxForm.patientPhone.trim() ||
      !rxForm.doctorName.trim() ||
      !rxForm.doctorLicense.trim() ||
      !rxForm.dosageInstructions.trim()
    ) {
      return;
    }

    const details = {
      patientName: rxForm.patientName.trim(),
      patientPhone: rxForm.patientPhone.trim(),
      doctorName: rxForm.doctorName.trim(),
      doctorLicense: rxForm.doctorLicense.trim(),
      dosageInstructions: rxForm.dosageInstructions.trim(),
    };

    setCart((prev) =>
      prev.map((item) => {
        if (item.key === rxModalItemKey) {
          return { ...item, rxDetails: details };
        }
        if (rxForm.applyToAllRx) {
          const prod = products.find((p) => p.id === item.productId);
          const isRx =
            prod && (prod.regulatoryClass === 'POM' || prod.regulatoryClass === 'Controlled');
          if (isRx && !item.rxDetails?.doctorName) {
            return {
              ...item,
              rxDetails: {
                ...details,
                dosageInstructions:
                  item.rxDetails?.dosageInstructions || details.dosageInstructions,
              },
            };
          }
        }
        return item;
      })
    );
    setRxModalItemKey(null);
  };

  const handleSwapSubstitute = (newProduct) => {
    const fefo = selectFefoBatch(newProduct.batches);
    if (!fefo || !altTargetCartKey) return;

    const requiresRx =
      newProduct.regulatoryClass === 'POM' || newProduct.regulatoryClass === 'Controlled';

    setCart((prev) =>
      prev.map((item) => {
        if (item.key !== altTargetCartKey) return item;
        return {
          ...item,
          productId: newProduct.id,
          batchId: fefo.id,
          saleMode: newProduct.packSize > fefo.quantity ? 'unit' : 'pack',
          qty: 1,
          discountPct: 0,
          rxDetails: requiresRx ? item.rxDetails : null,
        };
      })
    );

    setAltModalProductId(null);
    setAltTargetCartKey(null);
  };

  const handleCreateCustomer = (e) => {
    e.preventDefault();
    if (!newCustomerForm.name.trim()) return;
    const allergies = newCustomerForm.allergiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const created = onAddCustomer({
      name: newCustomerForm.name.trim(),
      phone: newCustomerForm.phone.trim(),
      allergies,
      notes: newCustomerForm.notes.trim(),
    });
    if (created?.id) {
      setSelectedCustomerId(created.id);
    }
    setNewCustomerForm({ name: '', phone: '', allergiesText: '', notes: '' });
    setShowNewCustomerModal(false);
  };

  const handleInitiateCheckout = () => {
    const missingLine = enrichedCart.find((line) => !line.rxComplete);
    if (missingLine) {
      openRxModalForLine(missingLine.key, missingLine.product, missingLine.rxDetails);
      return;
    }
    setPaymentError('');
    setCashTendered(String(cartSummary.grandTotal));
    setSplitCash('');
    setSplitMpesa('');
    setSplitCard('');
    setShowCheckoutModal(true);
  };

  const handleConfirmPayment = (e) => {
    e.preventDefault();
    setPaymentError('');
    const total = cartSummary.grandTotal;

    let paymentPayload = {
      mode: paymentMode,
      cashAmount: 0,
      cashTendered: 0,
      cashChange: 0,
      mpesaAmount: 0,
      mpesaRef: '',
      mpesaChannel: '',
      cardAmount: 0,
      cardRef: '',
    };

    if (paymentMode === 'Cash') {
      const tendered = Number(cashTendered || 0);
      if (tendered < total) {
        setPaymentError(`Cash tendered (${formatKES(tendered)}) is less than ${formatKES(total)}.`);
        return;
      }
      paymentPayload.cashAmount = total;
      paymentPayload.cashTendered = roundCurrency(tendered);
      paymentPayload.cashChange = roundCurrency(tendered - total);
    } else if (paymentMode === 'M-Pesa') {
      if (!mpesaRef.trim()) {
        setPaymentError('Enter the M-Pesa transaction confirmation code (e.g., UAB7K92MPX).');
        return;
      }
      paymentPayload.mpesaAmount = total;
      paymentPayload.mpesaRef = mpesaRef.trim().toUpperCase();
      paymentPayload.mpesaChannel = mpesaChannel;
    } else if (paymentMode === 'Card') {
      paymentPayload.cardAmount = total;
      paymentPayload.cardRef = cardRef.trim().toUpperCase() || 'POS-APPROVED';
    } else if (paymentMode === 'Split') {
      const cAmt = roundCurrency(Number(splitCash || 0));
      const mAmt = roundCurrency(Number(splitMpesa || 0));
      const kAmt = roundCurrency(Number(splitCard || 0));
      const sum = roundCurrency(cAmt + mAmt + kAmt);
      if (Math.abs(sum - total) > 0.05) {
        setPaymentError(
          `Split payments total (${formatKES(sum)}) must equal Grand Total (${formatKES(total)}).`
        );
        return;
      }
      if (mAmt > 0 && !mpesaRef.trim()) {
        setPaymentError('Enter the M-Pesa transaction reference for the mobile money portion.');
        return;
      }
      paymentPayload.cashAmount = cAmt;
      paymentPayload.cashTendered = cAmt;
      paymentPayload.cashChange = 0;
      paymentPayload.mpesaAmount = mAmt;
      paymentPayload.mpesaRef = mAmt > 0 ? mpesaRef.trim().toUpperCase() : '';
      paymentPayload.mpesaChannel = mAmt > 0 ? mpesaChannel : '';
      paymentPayload.cardAmount = kAmt;
      paymentPayload.cardRef = kAmt > 0 ? cardRef.trim().toUpperCase() || 'POS-SPLIT' : '';
    }

    const saleItems = enrichedCart.map((line) => ({
      productId: line.product.id,
      brandName: line.product.brandName,
      activeIngredient: line.product.activeIngredient,
      strength: line.product.strength,
      regulatoryClass: line.product.regulatoryClass,
      batchId: line.batch.id,
      batchNumber: line.batch.batchNumber,
      expiryDate: line.batch.expiryDate,
      saleMode: line.saleMode,
      unitLabel:
        line.saleMode === 'pack' ? line.product.packLabel : line.product.unitLabel,
      qty: line.qty,
      baseUnits: line.totals.baseUnits,
      unitPrice: line.totals.unitPrice,
      unitCost: line.totals.unitCost,
      discountPct: line.discountPct || 0,
      discountAmount: line.totals.discountAmount,
      taxRate: line.product.taxRate,
      netAmount: line.totals.netAmount,
      vatAmount: line.totals.vatAmount,
      lineTotal: line.totals.lineTotal,
      lineCost: line.totals.lineCost,
      dosageNote: line.rxDetails?.dosageInstructions || '',
      rxDetails: line.rxDetails || null,
    }));

    const firstRxLine = enrichedCart.find((l) => l.rxDetails?.patientName);

    onCompleteSale({
      customerId: selectedCustomer?.id || null,
      customerName:
        selectedCustomer?.name || firstRxLine?.rxDetails?.patientName || 'Walk-in Customer',
      customerPhone:
        selectedCustomer?.phone || firstRxLine?.rxDetails?.patientPhone || '',
      items: saleItems,
      exemptSubtotal: cartSummary.exemptSubtotal,
      taxableNet: cartSummary.taxableNet,
      totalVat: cartSummary.totalVat,
      totalDiscount: cartSummary.totalDiscount,
      grandTotal: cartSummary.grandTotal,
      totalCost: cartSummary.totalCost,
      payment: paymentPayload,
    });

    setCart([]);
    setShowCheckoutModal(false);
    setMpesaRef('');
    setCardRef('');
  };

  const altSourceProduct = useMemo(
    () => products.find((p) => p.id === altModalProductId) || null,
    [products, altModalProductId]
  );

  const altSubstitutes = useMemo(
    () => findGenericSubstitutes(altSourceProduct, products),
    [altSourceProduct, products]
  );

  const rxModalLine = enrichedCart.find((l) => l.key === rxModalItemKey) || null;

  return (
    <div className="max-w-[1600px] mx-auto px-4 lg:px-6 py-5">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(390px,1fr)] gap-5 items-start">
        {/* LEFT COLUMN: Search, Customer Profile & Product Catalog */}
        <section className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search brand, generic ingredient (e.g. Paracetamol), SKU, or scan barcode..."
                  className="w-full h-11 pl-10 pr-16 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-2 focus:outline-teal-600 focus:border-teal-600"
                />
                <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[11px] font-mono text-slate-500 bg-white border border-slate-200 rounded absolute right-3 top-1/2 -translate-y-1/2">
                  F2
                </kbd>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <select
                  aria-label="Simulate barcode scan"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) handleSimulateBarcodeScan(e.target.value);
                  }}
                  className="h-11 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 focus:outline-2 focus:outline-teal-600"
                >
                  <option value="">Simulate Scan...</option>
                  {products.slice(0, 8).map((p) => (
                    <option key={p.id} value={p.barcode}>
                      {p.barcode} · {p.brandName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {scanFeedback && (
              <div className="flex items-center justify-between text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
                <span className="inline-flex items-center gap-1.5">
                  <Barcode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {scanFeedback}
                </span>
                <button
                  type="button"
                  onClick={() => setScanFeedback('')}
                  className="text-teal-700 hover:text-teal-950"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Category Tabs + Customer Allergy Profile Row */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 xl:pb-0">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      selectedCategory === cat
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <select
                  aria-label="Select patient profile for allergy screening"
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="h-9 px-2.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-2 focus:outline-teal-600 max-w-[240px]"
                >
                  <option value="">Walk-in Customer (No Profile)</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.allergies?.length ? ` · Allergy: ${c.allergies.join(', ')}` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setShowNewCustomerModal(true)}
                  className="h-9 inline-flex items-center gap-1.5 px-2.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Patient</span>
                </button>
              </div>
            </div>

            {selectedCustomer && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                <div className="flex flex-wrap items-center gap-2 text-slate-700">
                  <span className="font-semibold text-slate-900">{selectedCustomer.name}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{selectedCustomer.phone}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      selectedCustomer.allergies?.length
                        ? 'font-semibold text-red-700'
                        : 'text-slate-500'
                    }
                  >
                    Allergies:{' '}
                    {selectedCustomer.allergies?.length
                      ? selectedCustomer.allergies.join(', ')
                      : 'None recorded'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCustomerId('')}
                  className="text-slate-500 hover:text-slate-900 underline"
                >
                  Clear patient
                </button>
              </div>
            )}
          </div>

          {/* Product Grid */}
          {filteredProducts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <p className="font-display text-base font-semibold text-slate-900">
                No matching pharmacy products
              </p>
              <p className="text-sm text-slate-500 mt-1">
                Try searching by generic molecule name (e.g., Amoxicillin, Paracetamol) or reset filters.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                }}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Reset Search
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredProducts.map((product) => {
                const metrics = getProductStockMetrics(product);
                const fefo = metrics.fefoBatch;
                const fefoStatus = fefo ? getBatchStatus(fefo) : 'expired';
                const fefoDays = fefo ? daysUntilExpiry(fefo.expiryDate) : -1;
                const allergyConflict = checkAllergyConflict(product, selectedCustomer);
                const isBlocked = !fefo || metrics.validUnits <= 0;
                const isRx =
                  product.regulatoryClass === 'POM' || product.regulatoryClass === 'Controlled';

                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={isBlocked}
                    onClick={() => handleAddProductToCart(product)}
                    className={`group text-left bg-white border rounded-xl p-3.5 transition-all flex flex-col justify-between gap-3 focus-visible:outline-2 focus-visible:outline-teal-600 ${
                      isBlocked
                        ? 'border-red-200 bg-red-50/30 opacity-75 cursor-not-allowed'
                        : allergyConflict
                          ? 'border-red-300 hover:border-red-500 hover:bg-red-50/20'
                          : 'border-slate-200 hover:border-teal-500 hover:shadow-xs'
                    }`}
                  >
                    <div className="space-y-1.5 w-full">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-sm font-semibold text-slate-900 leading-snug">
                          {product.brandName}{' '}
                          <span className="font-normal text-slate-500">{product.strength}</span>
                        </h3>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            product.regulatoryClass === 'Controlled'
                              ? 'text-red-700'
                              : isRx
                                ? 'text-amber-700'
                                : 'text-teal-700'
                          }`}
                        >
                          {product.regulatoryClass}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 truncate">
                        {product.activeIngredient}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span className="font-mono">{product.sku}</span>
                        <span aria-hidden="true">·</span>
                        <span>{product.taxRate > 0 ? '16% VAT' : 'VAT Exempt'}</span>
                        {product.packSize > 1 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Splittable ({product.packSize}/{product.unitShort})</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2 w-full pt-2 border-t border-slate-100">
                      {allergyConflict && (
                        <div className="flex items-center gap-1 text-[11px] font-semibold text-red-700">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Allergy Conflict: {allergyConflict.allergy}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[11px]">
                        {isBlocked ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                            <AlertOctagon className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {metrics.expiredUnits > 0
                                ? 'Expired — Blocked from POS'
                                : 'Out of Stock'}
                            </span>
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              fefoStatus === 'near-expiry' ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {fefoStatus === 'near-expiry' && (
                              <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                            )}
                            <span className="tabular-nums">
                              FEFO: {fefo.batchNumber} ({fefoDays}d)
                            </span>
                          </span>
                        )}

                        <span
                          className={`tabular-nums font-medium ${
                            metrics.isLowStock ? 'text-red-700' : 'text-slate-600'
                          }`}
                        >
                          {formatStockSummary(metrics.validUnits, product)}
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between">
                        <div>
                          <span className="font-display text-base font-bold text-slate-900 tabular-nums">
                            {formatKES(fefo ? fefo.sellingPrice : product.batches[0]?.sellingPrice || 0)}
                          </span>
                          <span className="text-[11px] text-slate-500 ml-1">
                            / {product.packSize > 1 ? 'pack' : product.unitLabel}
                          </span>
                        </div>

                        {roleMode === 'pharmacist' && fefo && (
                          <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                            Cost: {formatKES(fefo.costPrice)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: Cart, Clinical Safety, FEFO Switcher & Checkout */}
        <aside className="bg-white border border-slate-200 rounded-xl lg:sticky lg:top-20 flex flex-col max-h-[calc(100vh-6.5rem)]">
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Current Sale
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {enrichedCart.length} line{enrichedCart.length === 1 ? '' : 's'} ·{' '}
                {selectedCustomer ? selectedCustomer.name : 'Walk-in Customer'}
              </p>
            </div>
            {enrichedCart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs font-medium text-slate-500 hover:text-red-700 transition-colors"
              >
                Clear Cart
              </button>
            )}
          </div>

          {/* Allergy Alert Banner */}
          {cartSummary.allergyCount > 0 && (
            <div className="mx-4 mt-3 p-3 bg-red-50 border border-red-300 rounded-lg flex items-start gap-2.5 text-xs text-red-900">
              <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold">
                  Clinical Allergy Conflict Detected ({cartSummary.allergyCount})
                </div>
                <div className="text-red-800 mt-0.5">
                  Review highlighted items below or use View Alternatives to switch to a safe substitute.
                </div>
              </div>
            </div>
          )}

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-200 px-4">
            {enrichedCart.length === 0 ? (
              <div className="py-14 text-center">
                <p className="text-sm font-medium text-slate-700">Dispensing cart is empty</p>
                <p className="text-xs text-slate-500 mt-1">
                  Select any drug on the left or press F2 and scan a barcode.
                </p>
              </div>
            ) : (
              enrichedCart.map((line) => {
                const { product, batch, validBatches, totals, allergyConflict, requiresRx, rxComplete } =
                  line;
                const isNearExpiry = batch && getBatchStatus(batch) === 'near-expiry';
                const hasSubstitutes = findGenericSubstitutes(product, products).length > 0;

                return (
                  <div
                    key={line.key}
                    className={`py-3.5 space-y-2.5 ${allergyConflict ? 'bg-red-50/40 -mx-4 px-4' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display text-sm font-semibold text-slate-900 truncate">
                            {product.brandName}
                          </span>
                          <span className="text-xs text-slate-500 shrink-0">
                            {product.strength}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {product.activeIngredient} · {product.taxRate > 0 ? '16% VAT' : 'Exempt'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeCartItem(line.key)}
                        className="p-1 text-slate-400 hover:text-red-700 rounded transition-colors shrink-0"
                        aria-label={`Remove ${product.brandName}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {allergyConflict && (
                      <div className="text-[11px] font-medium text-red-800 bg-red-100/80 border border-red-200 rounded px-2 py-1.5">
                        {allergyConflict.reason}
                      </div>
                    )}

                    {/* FEFO Batch Selector + Unit Split */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-0.5">
                          Batch (FEFO Auto)
                        </label>
                        <select
                          value={batch?.id || ''}
                          onChange={(e) => handleBatchSwitch(line, e.target.value)}
                          className="w-full h-8 px-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-2 focus:outline-teal-600"
                        >
                          {validBatches.map((b, idx) => (
                            <option key={b.id} value={b.id}>
                              {idx === 0 ? '★ ' : ''}
                              {b.batchNumber} · Exp {formatDate(b.expiryDate)} ({b.quantity} {product.unitShort})
                            </option>
                          ))}
                        </select>
                      </div>

                      {product.packSize > 1 ? (
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-0.5">
                            Dispense Unit
                          </label>
                          <div className="grid grid-cols-2 p-0.5 bg-slate-100 border border-slate-200 rounded-md h-8">
                            <button
                              type="button"
                              onClick={() => handleModeSwitch(line, 'pack')}
                              className={`text-[11px] font-medium rounded transition-colors truncate px-1 ${
                                line.saleMode === 'pack'
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600'
                              }`}
                            >
                              Pack ({product.packSize})
                            </button>
                            <button
                              type="button"
                              onClick={() => handleModeSwitch(line, 'unit')}
                              className={`text-[11px] font-medium rounded transition-colors truncate px-1 ${
                                line.saleMode === 'unit'
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600'
                              }`}
                            >
                              {product.unitLabel}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-0.5">
                            Unit
                          </label>
                          <div className="h-8 px-2 flex items-center text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md">
                            {product.packLabel}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Action Row: Rx Log, View Alternatives, Near-Expiry Clearance */}
                    <div className="flex flex-wrap items-center gap-2">
                      {requiresRx && (
                        <button
                          type="button"
                          onClick={() => openRxModalForLine(line.key, product, line.rxDetails)}
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                            rxComplete
                              ? 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100'
                              : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                          }`}
                        >
                          <FileText className="w-3 h-3" aria-hidden="true" />
                          <span>{rxComplete ? 'Rx Logged ✓' : 'Log Rx Details (Req)'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setAltModalProductId(product.id);
                          setAltTargetCartKey(line.key);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
                        <span>
                          View Alternatives{hasSubstitutes ? '' : ' (0)'}
                        </span>
                      </button>

                      {isNearExpiry && (
                        <button
                          type="button"
                          onClick={() =>
                            updateCartItem(line.key, (item) => ({
                              ...item,
                              discountPct: item.discountPct === 15 ? 0 : 15,
                            }))
                          }
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                            line.discountPct === 15
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                          }`}
                        >
                          <span>
                            {line.discountPct === 15 ? '15% Clearance Applied' : 'Near-Expiry -15%'}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Quantity & Line Subtotal */}
                    <div className="flex items-center justify-between pt-1">
                      <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50">
                        <button
                          type="button"
                          onClick={() => handleQtyChange(line, -1)}
                          className="w-8 h-8 flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-l-lg"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-10 text-center text-xs font-semibold tabular-nums">
                          {line.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleQtyChange(line, 1)}
                          className="w-8 h-8 flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-r-lg"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="text-right">
                        <div className="text-sm font-bold text-slate-900 tabular-nums">
                          {formatKES(totals.lineTotal)}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {formatKES(totals.unitPrice)} / {line.saleMode === 'pack' ? 'pack' : product.unitShort}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Cart Footer Totals & Checkout */}
          <div className="p-4 border-t border-slate-200 bg-slate-50/70 rounded-b-xl space-y-3">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>VAT Exempt Subtotal</span>
                <span className="tabular-nums font-medium">
                  {formatKES(cartSummary.exemptSubtotal)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Taxable Net (Excl. VAT)</span>
                <span className="tabular-nums font-medium">
                  {formatKES(cartSummary.taxableNet)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Standard VAT (16%)</span>
                <span className="tabular-nums font-medium">
                  {formatKES(cartSummary.totalVat)}
                </span>
              </div>
              {cartSummary.totalDiscount > 0 && (
                <div className="flex justify-between text-amber-700 font-medium">
                  <span>Clearance Discount</span>
                  <span className="tabular-nums">-{formatKES(cartSummary.totalDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-2 border-t border-slate-200">
                <span className="font-display text-sm font-semibold text-slate-900">
                  Total Payable
                </span>
                <span className="font-display text-xl font-bold text-slate-900 tabular-nums">
                  {formatKES(cartSummary.grandTotal)}
                </span>
              </div>
              {roleMode === 'pharmacist' && enrichedCart.length > 0 && (
                <div className="flex justify-between text-[11px] text-teal-800 pt-0.5">
                  <span>Est. Gross Margin (Pharmacist Only)</span>
                  <span className="font-mono tabular-nums">
                    {formatKES(cartSummary.totalProfit)} ({cartSummary.marginPct}%)
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={enrichedCart.length === 0}
              onClick={handleInitiateCheckout}
              className="w-full h-11 px-4 flex items-center justify-between text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              <span>
                {cartSummary.missingRxCount > 0
                  ? `Complete Rx Compliance (${cartSummary.missingRxCount})`
                  : 'Proceed to Payment'}
              </span>
              <kbd className="text-[11px] font-mono bg-teal-800/80 px-1.5 py-0.5 rounded">
                F9
              </kbd>
            </button>
          </div>
        </aside>
      </div>

      {/* INLINE PRESCRIPTION / CONTROLLED DRUG MODAL */}
      {rxModalItemKey && rxModalLine && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Prescription Compliance Entry"
        >
          <form
            onSubmit={handleSaveRxDetails}
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50">
              <div>
                <div className="text-xs font-semibold text-amber-800">
                  {rxModalLine.product.regulatoryClass === 'Controlled'
                    ? 'Controlled Drug (DDA) Compliance Required'
                    : 'Prescription Only Medicine (POM) Log'}
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 mt-0.5">
                  {rxModalLine.product.brandName} ({rxModalLine.product.strength})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRxModalItemKey(null)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Patient Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={rxForm.patientName}
                    onChange={(e) => setRxForm((f) => ({ ...f, patientName: e.target.value }))}
                    placeholder="e.g. Wanjiku Kamau"
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Patient Phone *
                  </label>
                  <input
                    type="tel"
                    required
                    value={rxForm.patientPhone}
                    onChange={(e) => setRxForm((f) => ({ ...f, patientPhone: e.target.value }))}
                    placeholder="+254 7XX XXX XXX"
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Prescribing Doctor *
                  </label>
                  <input
                    type="text"
                    required
                    value={rxForm.doctorName}
                    onChange={(e) => setRxForm((f) => ({ ...f, doctorName: e.target.value }))}
                    placeholder="e.g. Dr. Grace Mwangi"
                    className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Doctor License / KMPDC No. *
                  </label>
                  <input
                    type="text"
                    required
                    value={rxForm.doctorLicense}
                    onChange={(e) => setRxForm((f) => ({ ...f, doctorLicense: e.target.value }))}
                    placeholder="e.g. KMPDC-A9042"
                    className="w-full h-10 px-3 text-sm font-mono border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Dosage Instructions (Printed on Receipt) *
                </label>
                <textarea
                  rows={2}
                  required
                  value={rxForm.dosageInstructions}
                  onChange={(e) =>
                    setRxForm((f) => ({ ...f, dosageInstructions: e.target.value }))
                  }
                  placeholder="e.g. 1 tablet twice daily after meals for 5 days"
                  className="w-full p-2.5 text-sm border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {DOSAGE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRxForm((f) => ({ ...f, dosageInstructions: preset }))}
                      className="px-2 py-1 text-[11px] text-slate-600 bg-slate-100 hover:bg-slate-200 rounded transition-colors text-left"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={rxForm.applyToAllRx}
                  onChange={(e) => setRxForm((f) => ({ ...f, applyToAllRx: e.target.checked }))}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <span>Also apply patient &amp; prescriber details to other unlogged Rx items in cart</span>
              </label>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRxModalItemKey(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Save Compliance Record
              </button>
            </div>
          </form>
        </div>
      )}

      {/* GENERIC SUBSTITUTE FINDER MODAL */}
      {altSourceProduct && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Generic Substitutes Finder"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50">
              <div>
                <div className="text-xs font-medium text-teal-700">
                  Generic &amp; Bio-Equivalent Substitute Finder
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 mt-0.5">
                  Alternatives for {altSourceProduct.brandName} ({altSourceProduct.activeIngredient})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAltModalProductId(null);
                  setAltTargetCartKey(null);
                }}
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 max-h-[65vh] overflow-y-auto">
              {altSubstitutes.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  No other in-stock brands share the active ingredient{' '}
                  <span className="font-semibold text-slate-800">
                    {altSourceProduct.activeIngredient}
                  </span>
                  .
                </div>
              ) : (
                altSubstitutes.map((sub) => {
                  const metrics = getProductStockMetrics(sub);
                  const fefo = metrics.fefoBatch;
                  const packPrice = getUnitSellingPrice(sub, fefo, 'pack');
                  return (
                    <div
                      key={sub.id}
                      className="p-3.5 border border-slate-200 rounded-lg flex items-center justify-between gap-3 hover:border-teal-400 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-display text-sm font-semibold text-slate-900">
                          {sub.brandName}{' '}
                          <span className="font-normal text-slate-500">{sub.strength}</span>
                        </div>
                        <div className="text-xs text-slate-600">
                          {sub.activeIngredient} · {sub.packLabel}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          Stock: {formatStockSummary(metrics.validUnits, sub)} · Batch:{' '}
                          {fefo?.batchNumber}
                        </div>
                      </div>
                      <div className="text-right shrink-0 space-y-1.5">
                        <div className="font-display text-sm font-bold text-slate-900 tabular-nums">
                          {formatKES(packPrice)}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSwapSubstitute(sub)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                        >
                          Swap to Brand
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* QUICK NEW PATIENT MODAL */}
      {showNewCustomerModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add Patient Profile"
        >
          <form
            onSubmit={handleCreateCustomer}
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Add Patient Allergy Profile
              </h3>
              <button
                type="button"
                onClick={() => setShowNewCustomerModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Patient Name *
                </label>
                <input
                  type="text"
                  required
                  value={newCustomerForm.name}
                  onChange={(e) => setNewCustomerForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Full Name"
                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={newCustomerForm.phone}
                  onChange={(e) => setNewCustomerForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="+254 7XX XXX XXX"
                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Known Allergies (comma-separated)
                </label>
                <input
                  type="text"
                  value={newCustomerForm.allergiesText}
                  onChange={(e) =>
                    setNewCustomerForm((f) => ({ ...f, allergiesText: e.target.value }))
                  }
                  placeholder="e.g. Penicillins, NSAIDs, Sulfa, Codeine"
                  className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {['Penicillins', 'NSAIDs', 'Paracetamol', 'Opioids / Codeine'].map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setNewCustomerForm((f) => ({
                          ...f,
                          allergiesText: f.allergiesText
                            ? `${f.allergiesText}, ${tag}`
                            : tag,
                        }))
                      }
                      className="px-2 py-0.5 text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded"
                    >
                      + {tag}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewCustomerModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                Save Patient
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MULTI-MODE CHECKOUT PAYMENT MODAL */}
      {showCheckoutModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Complete Payment"
        >
          <form
            onSubmit={handleConfirmPayment}
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg overflow-hidden my-auto"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Complete Checkout
                </h3>
                <p className="text-xs text-slate-500">
                  Amount Due:{' '}
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatKES(cartSummary.grandTotal)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {cartSummary.allergyCount > 0 && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900 font-medium">
                  Reminder: {cartSummary.allergyCount} item(s) flagged for patient allergy conflict. Confirm pharmacist override before dispensing.
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  Payment Method
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'Cash', label: 'Cash', icon: Wallet },
                    { id: 'M-Pesa', label: 'M-Pesa', icon: Smartphone },
                    { id: 'Card', label: 'Card', icon: CreditCard },
                    { id: 'Split', label: 'Split', icon: Split },
                  ].map((mode) => {
                    const Icon = mode.icon;
                    const active = paymentMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => {
                          setPaymentMode(mode.id);
                          setPaymentError('');
                        }}
                        className={`h-11 px-3 flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                          active
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{mode.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {paymentMode === 'Cash' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Cash Tendered (KES)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={cashTendered}
                      onChange={(e) => setCashTendered(e.target.value)}
                      className="w-full h-11 px-3 text-base font-mono font-semibold border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600 tabular-nums"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCashTendered(String(cartSummary.grandTotal))}
                      className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-md"
                    >
                      Exact ({formatKES(cartSummary.grandTotal)})
                    </button>
                    {[500, 1000, 2000, 5000].map((note) => (
                      <button
                        key={note}
                        type="button"
                        onClick={() => setCashTendered(String(note))}
                        className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-md tabular-nums"
                      >
                        KES {note.toLocaleString()}
                      </button>
                    ))}
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex justify-between items-center">
                    <span className="text-xs font-medium text-slate-600">Change Due to Customer</span>
                    <span
                      className={`font-display text-lg font-bold tabular-nums ${
                        Number(cashTendered || 0) >= cartSummary.grandTotal
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }`}
                    >
                      {Number(cashTendered || 0) >= cartSummary.grandTotal
                        ? formatKES(Number(cashTendered || 0) - cartSummary.grandTotal)
                        : `Short ${formatKES(cartSummary.grandTotal - Number(cashTendered || 0))}`}
                    </span>
                  </div>
                </div>
              )}

              {paymentMode === 'M-Pesa' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Mobile Money Channel
                    </label>
                    <select
                      value={mpesaChannel}
                      onChange={(e) => setMpesaChannel(e.target.value)}
                      className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                    >
                      <option value={`Till ${PHARMACY_PROFILE.tillNumber}`}>
                        M-Pesa Buy Goods Till ({PHARMACY_PROFILE.tillNumber})
                      </option>
                      <option value={`Paybill ${PHARMACY_PROFILE.paybill}`}>
                        M-Pesa Paybill ({PHARMACY_PROFILE.paybill})
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Transaction Reference Code *
                    </label>
                    <input
                      type="text"
                      required
                      value={mpesaRef}
                      onChange={(e) => setMpesaRef(e.target.value)}
                      placeholder="e.g. UAB9K42MPX"
                      className="w-full h-10 px-3 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                    />
                  </div>
                </div>
              )}

              {paymentMode === 'Card' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Card Approval / Last 4 Digits
                  </label>
                  <input
                    type="text"
                    value={cardRef}
                    onChange={(e) => setCardRef(e.target.value)}
                    placeholder="e.g. VISA-4910"
                    className="w-full h-10 px-3 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-2 focus:outline-teal-600"
                  />
                </div>
              )}

              {paymentMode === 'Split' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Cash (KES)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={splitCash}
                        onChange={(e) => setSplitCash(e.target.value)}
                        placeholder="0.00"
                        className="w-full h-9 px-2.5 text-sm font-mono border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        M-Pesa (KES)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={splitMpesa}
                        onChange={(e) => setSplitMpesa(e.target.value)}
                        placeholder="0.00"
                        className="w-full h-9 px-2.5 text-sm font-mono border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Card (KES)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={splitCard}
                        onChange={(e) => setSplitCard(e.target.value)}
                        placeholder="0.00"
                        className="w-full h-9 px-2.5 text-sm font-mono border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                  {Number(splitMpesa || 0) > 0 && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        M-Pesa Reference Code *
                      </label>
                      <input
                        type="text"
                        value={mpesaRef}
                        onChange={(e) => setMpesaRef(e.target.value)}
                        placeholder="e.g. UAB9K42MPX"
                        className="w-full h-9 px-3 text-sm font-mono uppercase border border-slate-200 rounded-lg"
                      />
                    </div>
                  )}
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex justify-between text-xs">
                    <span className="text-slate-600">Remaining Balance to Allocate:</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      {formatKES(
                        roundCurrency(
                          cartSummary.grandTotal -
                            (Number(splitCash || 0) +
                              Number(splitMpesa || 0) +
                              Number(splitCard || 0))
                        )
                      )}
                    </span>
                  </div>
                </div>
              )}

              {paymentError && (
                <div className="p-2.5 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {paymentError}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Confirm &amp; Print Receipt</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
