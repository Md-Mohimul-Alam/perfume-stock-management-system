import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import API from '../../api/axios';
import {
  Plus, Search, Eye, Edit, Trash2, X,
  CheckCircle, AlertCircle, Upload,
  PlusCircle, MinusCircle, CreditCard,
  Wallet
} from 'lucide-react';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';

const PurchaseList = () => {
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);

  const [filter, setFilter] = useState({
    itemType: '',
    supplier: '',
    paymentStatus: ''
  });

  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState({
    start: '',
    end: ''
  });

  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [selectedPurchase, setSelectedPurchase] = useState(null);

  // Payment state
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    method: 'Cash',
    paymentDate: new Date().toISOString().slice(0, 10),
    note: ''
  });

  // Edit state
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState(null);

  const [editForm, setEditForm] = useState({
    supplier: '',
    purchaseDate: '',
    notes: '',
    items: []
  });

  const [editLoading, setEditLoading] = useState(false);

  // Inventory items
  const [allMaterials, setAllMaterials] = useState([]);
  const [allBottles, setAllBottles] = useState([]);
  const [itemsLoading, setItemsLoading] = useState(false);

  // Upload state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);

  // Summary
  const [summary, setSummary] = useState({
    totalMaterialCost: 0,
    totalBottleCost: 0,
    grandTotal: 0,
    totalPaid: 0,
    totalOutstanding: 0
  });

  // --------------------------------------------------
  // Helpers
  // --------------------------------------------------

  const toNumber = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  };

  const getId = (value) => {
    if (!value) return '';

    if (typeof value === 'object') {
      return String(value._id || value.id || '');
    }

    return String(value);
  };

  const normalizeSKU = (value) => {
    return String(value || '').trim().toUpperCase();
  };

  const normalizeColumn = (value) => {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  };

  const formatMoney = (value) => {
    return toNumber(value).toLocaleString('en-BD', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  };

  const formatDate = (value) => {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  };

  const getDateInputValue = (value) => {
    if (!value) return '';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '';

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  };

  const getSpreadsheetDate = (value) => {
    if (!value) return new Date();

    if (typeof value === 'number') {
      const parsed = XLSX.SSF.parse_date_code(value);

      if (parsed) {
        return new Date(
          parsed.y,
          parsed.m - 1,
          parsed.d,
          parsed.H || 0,
          parsed.M || 0,
          parsed.S || 0
        );
      }

      return null;
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? null : date;
  };

  // Legacy purchases without paidAmount are considered fully paid.
  const getPaidAmount = (purchase) => {
    if (
      purchase?.calculatedPaidAmount !== undefined &&
      purchase?.calculatedPaidAmount !== null
    ) {
      return toNumber(purchase.calculatedPaidAmount);
    }

    if (
      purchase?.paidAmount === undefined ||
      purchase?.paidAmount === null
    ) {
      return toNumber(purchase?.totalAmount);
    }

    return toNumber(purchase.paidAmount);
  };

  const getOutstandingAmount = (purchase) => {
    if (
      purchase?.outstandingAmount !== undefined &&
      purchase?.outstandingAmount !== null
    ) {
      return Math.max(0, toNumber(purchase.outstandingAmount));
    }

    return Math.max(
      0,
      toNumber(purchase?.totalAmount) - getPaidAmount(purchase)
    );
  };

  const getPaymentStatus = (purchase) => {
    if (purchase?.paymentStatus) {
      return purchase.paymentStatus;
    }

    const total = toNumber(purchase?.totalAmount);
    const paid = getPaidAmount(purchase);

    if (paid <= 0) return 'unpaid';
    if (paid >= total) return 'paid';

    return 'partial';
  };

  const getPaymentStatusStyle = (status) => {
    switch (status) {
      case 'paid':
        return 'bg-green-100 text-green-700 border-green-200';

      case 'partial':
        return 'bg-amber-100 text-amber-700 border-amber-200';

      default:
        return 'bg-red-100 text-red-700 border-red-200';
    }
  };

  const getPaymentStatusLabel = (status) => {
    switch (status) {
      case 'paid':
        return 'Paid';

      case 'partial':
        return 'Partially Paid';

      default:
        return 'Unpaid';
    }
  };

  const getItemSearchLabel = (itemType, itemId) => {
    const id = getId(itemId);

    if (itemType === 'RawMaterial') {
      const material = allMaterials.find(
        item => getId(item._id) === id
      );

      return material
        ? `${material.sku || ''} ${material.name || ''}`.trim()
        : '';
    }

    if (itemType === 'Bottle') {
      const bottle = allBottles.find(
        item => getId(item._id) === id
      );

      return bottle
        ? `${bottle.sku || ''} ${bottle.sizeMl || ''}ml ${bottle.type || ''}`.trim()
        : '';
    }

    return '';
  };

  const getItemDisplayName = (itemType, item) => {
    if (item && typeof item === 'object') {
      if (item.sizeMl) {
        return `${item.sizeMl}ml (${item.type || 'Bottle'})`;
      }

      return item.name || item.sku || 'Unknown';
    }

    const id = getId(item);

    if (itemType === 'RawMaterial') {
      const material = allMaterials.find(
        material => getId(material._id) === id
      );

      return material?.name || material?.sku || 'Unknown';
    }

    const bottle = allBottles.find(
      bottle => getId(bottle._id) === id
    );

    return bottle
      ? `${bottle.sizeMl}ml (${bottle.type || 'Bottle'})`
      : 'Unknown';
  };

  const calculateSummary = (data) => {
    let materialCost = 0;
    let bottleCost = 0;
    let totalPaid = 0;
    let totalOutstanding = 0;

    (Array.isArray(data) ? data : []).forEach(purchase => {
      (purchase.items || []).forEach(item => {
        const cost = toNumber(item.totalCost);

        if (item.itemType === 'RawMaterial') {
          materialCost += cost;
        } else if (item.itemType === 'Bottle') {
          bottleCost += cost;
        }
      });

      totalPaid += getPaidAmount(purchase);
      totalOutstanding += getOutstandingAmount(purchase);
    });

    setSummary({
      totalMaterialCost: materialCost,
      totalBottleCost: bottleCost,
      grandTotal: materialCost + bottleCost,
      totalPaid,
      totalOutstanding
    });
  };

  // --------------------------------------------------
  // Fetch purchases and inventory
  // --------------------------------------------------

  const fetchPurchases = async () => {
    setLoading(true);

    try {
      const { data } = await API.get('/purchases');

      const purchaseData = Array.isArray(data) ? data : [];

      setPurchases(purchaseData);
      calculateSummary(purchaseData);
    } catch (error) {
      console.error('Failed to load purchases:', error);
      toast.error('Failed to load purchases');
    } finally {
      setLoading(false);
    }
  };

  const fetchItems = async () => {
    setItemsLoading(true);

    try {
      const [materialsRes, bottlesRes] = await Promise.all([
        API.get('/inventory/materials'),
        API.get('/inventory/bottles')
      ]);

      setAllMaterials(
        Array.isArray(materialsRes.data) ? materialsRes.data : []
      );

      setAllBottles(
        Array.isArray(bottlesRes.data) ? bottlesRes.data : []
      );
    } catch (error) {
      console.error('Failed to load inventory items:', error);
      toast.error('Failed to load inventory items');
    } finally {
      setItemsLoading(false);
    }
  };

  const refreshData = async () => {
    await Promise.all([
      fetchPurchases(),
      fetchItems()
    ]);
  };

  useEffect(() => {
    refreshData();
  }, []);

  // --------------------------------------------------
  // View purchase details
  // --------------------------------------------------

  const viewDetails = async (id) => {
    try {
      const { data } = await API.get(`/purchases/${id}`);

      setSelectedPurchase(data);
      setShowDetailsModal(true);
      setShowPaymentForm(false);

      setPaymentForm({
        amount: '',
        method: 'Cash',
        paymentDate: new Date().toISOString().slice(0, 10),
        note: ''
      });
    } catch (error) {
      console.error('Failed to load purchase details:', error);
      toast.error('Failed to load purchase details');
    }
  };

  // --------------------------------------------------
  // Record supplier payment
  // --------------------------------------------------

  const openPaymentForm = () => {
    if (!selectedPurchase) return;

    const outstanding = getOutstandingAmount(selectedPurchase);

    if (outstanding <= 0) {
      toast.error('This purchase is already fully paid');
      return;
    }

    setPaymentForm({
      amount: outstanding.toFixed(2),
      method: 'Cash',
      paymentDate: new Date().toISOString().slice(0, 10),
      note: ''
    });

    setShowPaymentForm(true);
  };

  const handlePaymentSubmit = async (event) => {
    event.preventDefault();

    if (!selectedPurchase) return;

    const amount = Number(paymentForm.amount);
    const outstanding = getOutstandingAmount(selectedPurchase);

    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid payment amount');
      return;
    }

    if (amount > outstanding + 0.001) {
      toast.error(
        `Payment cannot exceed the outstanding amount of ৳${formatMoney(outstanding)}`
      );
      return;
    }

    if (!paymentForm.paymentDate) {
      toast.error('Please select a payment date');
      return;
    }

    setPaymentLoading(true);

    try {
      const { data } = await API.post(
        `/purchases/${selectedPurchase._id}/payments`,
        {
          amount,
          method: paymentForm.method,
          paymentDate: paymentForm.paymentDate,
          note: paymentForm.note.trim()
        }
      );

      if (!data?.purchase) {
        throw new Error('Updated purchase information was not returned');
      }

      setSelectedPurchase(data.purchase);
      setShowPaymentForm(false);

      setPaymentForm({
        amount: '',
        method: 'Cash',
        paymentDate: new Date().toISOString().slice(0, 10),
        note: ''
      });

      toast.success(
        data.message || 'Payment recorded successfully'
      );

      await fetchPurchases();
    } catch (error) {
      console.error('Payment recording failed:', error);

      toast.error(
        error.response?.data?.message ||
        error.message ||
        'Failed to record payment'
      );
    } finally {
      setPaymentLoading(false);
    }
  };

  // --------------------------------------------------
  // Edit purchase
  // --------------------------------------------------

  const openEditModal = async (purchase) => {
    try {
      const [materialsRes, bottlesRes] = await Promise.all([
        API.get('/inventory/materials'),
        API.get('/inventory/bottles')
      ]);

      setAllMaterials(
        Array.isArray(materialsRes.data) ? materialsRes.data : []
      );

      setAllBottles(
        Array.isArray(bottlesRes.data) ? bottlesRes.data : []
      );
    } catch (error) {
      console.error('Failed to load inventory:', error);
      toast.error('Failed to load inventory for item selection');
      return;
    }

    setEditingPurchase(purchase);

    setEditForm({
      supplier: purchase.supplier || '',
      purchaseDate: getDateInputValue(purchase.purchaseDate),
      notes: purchase.notes || '',

      items: (purchase.items || []).map(item => ({
        _id: item._id || null,
        itemType: item.itemType,
        itemId: getId(item.item),
        quantity: toNumber(item.quantity),
        costPerUnit: toNumber(item.costPerUnit),
        totalCost: toNumber(item.totalCost)
      }))
    });

    setShowEditModal(true);
  };

  const addEditItem = () => {
    setEditForm(previous => ({
      ...previous,
      items: [
        ...previous.items,
        {
          _id: null,
          itemType: 'RawMaterial',
          itemId: '',
          quantity: 1,
          costPerUnit: 0,
          totalCost: 0
        }
      ]
    }));
  };

  const removeEditItem = (index) => {
    setEditForm(previous => ({
      ...previous,
      items: previous.items.filter((_, i) => i !== index)
    }));
  };

  const updateEditItem = (index, field, value) => {
    setEditForm(previous => {
      const newItems = [...previous.items];
      const item = { ...newItems[index] };

      if (field === 'itemType') {
        item.itemType = value;
        item.itemId = '';
        item.costPerUnit = 0;
        item.totalCost = 0;
      } else if (field === 'itemId') {
        item.itemId = value;
      } else if (field === 'quantity' || field === 'costPerUnit') {
        item[field] = value === '' ? '' : Math.max(0, Number(value));

        item.totalCost =
          toNumber(item.quantity) * toNumber(item.costPerUnit);
      }

      newItems[index] = item;

      return {
        ...previous,
        items: newItems
      };
    });
  };

  const handleEditSubmit = async (event) => {
    event.preventDefault();

    if (!editingPurchase) return;

    if (!editForm.purchaseDate) {
      toast.error('Please select a purchase date');
      return;
    }

    if (!editForm.items.length) {
      toast.error('A purchase must contain at least one item');
      return;
    }

    for (let index = 0; index < editForm.items.length; index++) {
      const item = editForm.items[index];

      if (!item.itemId) {
        toast.error(`Row ${index + 1}: Please select an item`);
        return;
      }

      if (
        !Number.isFinite(Number(item.quantity)) ||
        Number(item.quantity) <= 0
      ) {
        toast.error(`Row ${index + 1}: Quantity must be positive`);
        return;
      }

      if (
        !Number.isFinite(Number(item.costPerUnit)) ||
        Number(item.costPerUnit) <= 0
      ) {
        toast.error(`Row ${index + 1}: Cost per unit must be positive`);
        return;
      }
    }

    setEditLoading(true);

    try {
      const payload = {
        supplier: editForm.supplier.trim(),
        purchaseDate: editForm.purchaseDate,
        notes: editForm.notes.trim(),

        items: editForm.items.map(item => ({
          itemType: item.itemType,
          item: item.itemId,
          quantity: Number(item.quantity),
          costPerUnit: Number(item.costPerUnit),
          totalCost:
            Number(item.quantity) * Number(item.costPerUnit)
        }))
      };

      await API.put(
        `/purchases/${editingPurchase._id}`,
        payload
      );

      toast.success('Purchase updated successfully');

      setShowEditModal(false);
      setEditingPurchase(null);

      await refreshData();
    } catch (error) {
      console.error('Purchase update failed:', error);

      toast.error(
        error.response?.data?.message || 'Update failed'
      );
    } finally {
      setEditLoading(false);
    }
  };

  // --------------------------------------------------
  // Delete purchase
  // --------------------------------------------------

  const handleDelete = async (id, invoiceNo) => {
    const confirmed = window.confirm(
      `Delete purchase ${invoiceNo}? This will reverse stock.`
    );

    if (!confirmed) return;

    try {
      await API.delete(`/purchases/${id}`);

      toast.success('Purchase deleted and stock reversed');

      await refreshData();
    } catch (error) {
      console.error('Purchase deletion failed:', error);

      toast.error(
        error.response?.data?.message || 'Delete failed'
      );
    }
  };
    // --------------------------------------------------
  // Excel / CSV upload
  // --------------------------------------------------

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];

    if (!file) {
      setUploadFile(null);
      return;
    }

    const allowedExtensions = /\.(csv|xlsx|xls)$/i;

    if (!allowedExtensions.test(file.name)) {
      toast.error('Please select a CSV or Excel file');
      event.target.value = '';
      setUploadFile(null);
      return;
    }

    setUploadFile(file);
    setUploadResult(null);
  };

  const readFileAsArrayBuffer = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = event => resolve(event.target.result);
      reader.onerror = () => reject(
        new Error('Unable to read the selected file')
      );

      reader.readAsArrayBuffer(file);
    });
  };

  const handleUploadSubmit = async (event) => {
    event.preventDefault();

    if (!uploadFile) {
      toast.error('Please select a file');
      return;
    }

    setUploading(true);
    setUploadResult(null);

    try {
      const fileBuffer = await readFileAsArrayBuffer(uploadFile);

      const workbook = XLSX.read(fileBuffer, {
        type: 'array',
        cellDates: true
      });

      if (!workbook.SheetNames.length) {
        throw new Error('The uploaded file contains no worksheets');
      }

      const sheet = workbook.Sheets[workbook.SheetNames[0]];

      const rows = XLSX.utils.sheet_to_json(sheet, {
        defval: '',
        raw: true
      });

      if (!rows.length) {
        throw new Error('File is empty');
      }

      const columns = Object.keys(rows[0]);

      const findCol = (possibleNames) => {
        for (const name of possibleNames) {
          const found = columns.find(
            column =>
              normalizeColumn(column) === normalizeColumn(name)
          );

          if (found) return found;
        }

        return null;
      };

      const columnMap = {
        itemType: findCol([
          'item type',
          'type',
          'material type'
        ]),

        itemSKU: findCol([
          'sku',
          'item sku',
          'product sku'
        ]),

        quantity: findCol([
          'quantity',
          'qty',
          'units'
        ]),

        costPerUnit: findCol([
          'cost per unit',
          'unit cost',
          'price',
          'cost'
        ]),

        invoice: findCol([
          'invoice',
          'invoice no',
          'invoiceno'
        ]),

        supplier: findCol([
          'supplier',
          'vendor'
        ]),

        date: findCol([
          'date',
          'purchase date'
        ]),

        notes: findCol([
          'notes',
          'remark'
        ])
      };

      const requiredColumns = [
        'itemType',
        'itemSKU',
        'quantity',
        'costPerUnit'
      ];

      const missingColumns = requiredColumns.filter(
        key => !columnMap[key]
      );

      if (missingColumns.length) {
        throw new Error(
          `Missing columns: ${missingColumns.join(', ')}. ` +
          `Found: ${columns.join(', ')}`
        );
      }

      const [materialsRes, bottlesRes] = await Promise.all([
        API.get('/inventory/materials'),
        API.get('/inventory/bottles')
      ]);

      const materialMap = new Map();
      const bottleMap = new Map();

      (materialsRes.data || []).forEach(material => {
        const sku = normalizeSKU(material.sku);

        if (sku) {
          materialMap.set(sku, material._id);
        }
      });

      (bottlesRes.data || []).forEach(bottle => {
        const sku = normalizeSKU(bottle.sku);

        if (sku) {
          bottleMap.set(sku, bottle._id);
        }
      });

      const purchasesMap = new Map();
      const errors = [];
      const timestamp = Date.now();

      for (let index = 0; index < rows.length; index++) {
        const row = rows[index];
        const rowNumber = index + 2;

        try {
          const sku = normalizeSKU(row[columnMap.itemSKU]);

          const itemTypeRaw = String(
            row[columnMap.itemType] || ''
          ).trim().toLowerCase();

          if (!sku) {
            errors.push(`Row ${rowNumber}: SKU is missing`);
            continue;
          }

          let itemType;

          if (
            itemTypeRaw.includes('bottle') ||
            itemTypeRaw.includes('glass')
          ) {
            itemType = 'Bottle';
          } else if (
            itemTypeRaw.includes('oil') ||
            itemTypeRaw.includes('material') ||
            itemTypeRaw.includes('raw')
          ) {
            itemType = 'RawMaterial';
          } else if (itemTypeRaw) {
            errors.push(
              `Row ${rowNumber}: Unknown item type "${itemTypeRaw}"`
            );
            continue;
          } else {
            itemType = sku.startsWith('BTL')
              ? 'Bottle'
              : 'RawMaterial';
          }

          const quantity = Number(row[columnMap.quantity]);
          const costPerUnit = Number(row[columnMap.costPerUnit]);

          if (
            !Number.isFinite(quantity) ||
            quantity <= 0 ||
            !Number.isFinite(costPerUnit) ||
            costPerUnit <= 0
          ) {
            errors.push(
              `Row ${rowNumber}: Invalid quantity or cost`
            );
            continue;
          }

          const itemId = itemType === 'RawMaterial'
            ? materialMap.get(sku)
            : bottleMap.get(sku);

          if (!itemId) {
            errors.push(
              `Row ${rowNumber}: ${itemType} not found for SKU "${sku}"`
            );
            continue;
          }

          const totalCost = quantity * costPerUnit;

          let invoice = columnMap.invoice
            ? String(row[columnMap.invoice] || '').trim()
            : '';

          if (!invoice) {
            invoice = `PUR-${timestamp}-${String(index + 1).padStart(3, '0')}`;
          }

          let purchaseDate = new Date();

          if (columnMap.date && row[columnMap.date] !== '') {
            purchaseDate = getSpreadsheetDate(row[columnMap.date]);

            if (!purchaseDate) {
              errors.push(
                `Row ${rowNumber}: Invalid purchase date`
              );
              continue;
            }
          }

          if (!purchasesMap.has(invoice)) {
            purchasesMap.set(invoice, {
              invoiceNo: invoice,

              supplier: columnMap.supplier
                ? String(row[columnMap.supplier] || '').trim()
                : '',

              purchaseDate,

              notes: columnMap.notes
                ? String(row[columnMap.notes] || '').trim()
                : '',

              items: []
            });
          }

          const purchase = purchasesMap.get(invoice);

          purchase.items.push({
            itemType,
            item: itemId,
            quantity,
            costPerUnit,
            totalCost
          });
        } catch (error) {
          errors.push(
            `Row ${rowNumber}: ${error.message || 'Invalid row'}`
          );
        }
      }

      const purchasesArray = Array.from(
        purchasesMap.values()
      ).filter(purchase => purchase.items.length > 0);

      if (!purchasesArray.length) {
        setUploadResult({
          success: false,
          message:
            `No valid purchases found. ${errors.length} row(s) had errors.`,
          errors
        });

        return;
      }

      const response = await API.post('/purchases/bulk', {
        purchases: purchasesArray
      });

      const backendData = response.data || {};

      setUploadResult({
        success: true,
        data: backendData,
        errors: [
          ...errors,
          ...(Array.isArray(backendData.errors)
            ? backendData.errors
            : [])
        ]
      });

      toast.success(
        backendData.message || 'Bulk upload completed'
      );

      await refreshData();

      setUploadFile(null);
    } catch (error) {
      console.error('Bulk upload failed:', error);

      setUploadResult({
        success: false,
        message:
          error.response?.data?.message ||
          error.message ||
          'Upload failed'
      });

      toast.error(
        error.response?.data?.message || 'Upload failed'
      );
    } finally {
      setUploading(false);
    }
  };

  // --------------------------------------------------
  // Filtering and searching
  // --------------------------------------------------

  const getFilteredPurchases = () => {
    let filtered = [...purchases];

    if (filter.itemType) {
      filtered = filtered.filter(purchase =>
        (purchase.items || []).some(
          item => item.itemType === filter.itemType
        )
      );
    }

    if (filter.supplier) {
      filtered = filtered.filter(purchase =>
        String(purchase.supplier || '')
          .toLowerCase()
          .includes(filter.supplier.toLowerCase())
      );
    }

    if (filter.paymentStatus) {
      filtered = filtered.filter(
        purchase =>
          getPaymentStatus(purchase) === filter.paymentStatus
      );
    }

    if (search.trim()) {
      const lowerSearch = search.trim().toLowerCase();

      filtered = filtered.filter(purchase => {
        const invoiceMatch = String(
          purchase.invoiceNo || ''
        ).toLowerCase().includes(lowerSearch);

        const supplierMatch = String(
          purchase.supplier || ''
        ).toLowerCase().includes(lowerSearch);

        if (invoiceMatch || supplierMatch) return true;

        return (purchase.items || []).some(item => {
          const label = getItemSearchLabel(
            item.itemType,
            item.item
          );

          return label.toLowerCase().includes(lowerSearch);
        });
      });
    }

    if (dateRange.start || dateRange.end) {
      filtered = filtered.filter(purchase => {
        const purchaseDate = new Date(purchase.purchaseDate);

        if (Number.isNaN(purchaseDate.getTime())) {
          return false;
        }

        if (dateRange.start) {
          const start = new Date(`${dateRange.start}T00:00:00`);

          if (purchaseDate < start) return false;
        }

        if (dateRange.end) {
          const end = new Date(`${dateRange.end}T23:59:59.999`);

          if (purchaseDate > end) return false;
        }

        return true;
      });
    }

    return filtered.sort(
      (a, b) =>
        new Date(b.purchaseDate) - new Date(a.purchaseDate)
    );
  };

  const filteredPurchases = getFilteredPurchases();

  const suppliers = [
    ...new Set(
      purchases
        .map(purchase => purchase.supplier)
        .filter(Boolean)
    )
  ].sort((a, b) => a.localeCompare(b));

  const clearFilters = () => {
    setFilter({
      itemType: '',
      supplier: '',
      paymentStatus: ''
    });

    setSearch('');

    setDateRange({
      start: '',
      end: ''
    });
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto">

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">
            Purchase History
          </h1>

          <p className="text-gray-500 text-sm">
            Track purchases, supplier payments and outstanding balances
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => {
              setUploadResult(null);
              setUploadFile(null);
              setShowUploadModal(true);
            }}
            className="flex items-center gap-2 bg-green-600 text-white px-3 py-2 sm:px-4 sm:py-2.5 rounded-lg hover:bg-green-700 transition shadow-md shadow-green-500/30 text-sm"
          >
            <Upload size={18} />
            Upload Purchases
          </button>

          <Link
            to="/purchases/new"
            className="flex items-center gap-2 bg-amber-600 text-white px-3 py-2 sm:px-4 sm:py-2.5 rounded-lg hover:bg-amber-700 transition shadow-md shadow-amber-500/30 text-sm"
          >
            <Plus size={18} />
            New Purchase
          </Link>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-6">

        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-4">
          <p className="text-xs text-gray-500 uppercase tracking-wider">
            Raw Materials Cost
          </p>

          <p className="text-xl font-bold text-amber-600 mt-1">
            ৳{formatMoney(summary.totalMaterialCost)}
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-4">
          <p className="text-xs text-gray-500 uppercase tracking-wider">
            Bottles Cost
          </p>

          <p className="text-xl font-bold text-blue-600 mt-1">
            ৳{formatMoney(summary.totalBottleCost)}
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-4">
          <p className="text-xs text-gray-500 uppercase tracking-wider">
            Total Purchase Cost
          </p>

          <p className="text-xl font-bold text-gray-800 mt-1">
            ৳{formatMoney(summary.grandTotal)}
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-4">
          <p className="text-xs text-gray-500 uppercase tracking-wider">
            Total Paid
          </p>

          <p className="text-xl font-bold text-green-600 mt-1">
            ৳{formatMoney(summary.totalPaid)}
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-4">
          <p className="text-xs text-gray-500 uppercase tracking-wider">
            Outstanding
          </p>

          <p className="text-xl font-bold text-red-600 mt-1">
            ৳{formatMoney(summary.totalOutstanding)}
          </p>
        </div>

      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-3 sm:p-4 mb-6 flex flex-wrap items-end gap-3 sm:gap-4">

        <div className="flex-1 min-w-[180px] sm:min-w-[200px]">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Search
          </label>

          <div className="relative">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              size={18}
            />

            <input
              type="text"
              placeholder="Invoice, Supplier or SKU"
              value={search}
              onChange={event => setSearch(event.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none text-sm"
            />
          </div>
        </div>

        <div className="min-w-[140px] sm:min-w-[150px]">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Item Type
          </label>

          <select
            value={filter.itemType}
            onChange={event =>
              setFilter(previous => ({
                ...previous,
                itemType: event.target.value
              }))
            }
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none bg-white text-sm"
          >
            <option value="">All Types</option>
            <option value="RawMaterial">Raw Materials</option>
            <option value="Bottle">Bottles</option>
          </select>
        </div>

        <div className="min-w-[140px] sm:min-w-[150px]">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Payment Status
          </label>

          <select
            value={filter.paymentStatus}
            onChange={event =>
              setFilter(previous => ({
                ...previous,
                paymentStatus: event.target.value
              }))
            }
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none bg-white text-sm"
          >
            <option value="">All Payments</option>
            <option value="paid">Paid</option>
            <option value="partial">Partially Paid</option>
            <option value="unpaid">Unpaid</option>
          </select>
        </div>

        <div className="min-w-[140px] sm:min-w-[150px]">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Supplier
          </label>

          <select
            value={filter.supplier}
            onChange={event =>
              setFilter(previous => ({
                ...previous,
                supplier: event.target.value
              }))
            }
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none bg-white text-sm"
          >
            <option value="">All Suppliers</option>

            {suppliers.map(supplier => (
              <option key={supplier} value={supplier}>
                {supplier}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-[140px] sm:min-w-[150px]">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            From
          </label>

          <input
            type="date"
            value={dateRange.start}
            onChange={event =>
              setDateRange(previous => ({
                ...previous,
                start: event.target.value
              }))
            }
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none text-sm"
          />
        </div>

        <div className="min-w-[140px] sm:min-w-[150px]">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            To
          </label>

          <input
            type="date"
            value={dateRange.end}
            onChange={event =>
              setDateRange(previous => ({
                ...previous,
                end: event.target.value
              }))
            }
            min={dateRange.start || undefined}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none text-sm"
          />
        </div>

        <button
          onClick={clearFilters}
          className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm whitespace-nowrap"
        >
          Clear
        </button>
      </div>

      {/* Purchase Table */}
      {loading ? (
        <div className="flex justify-center items-center h-64">
          <div className="animate-pulse flex flex-col items-center">
            <div className="w-12 h-12 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />

            <p className="text-gray-500 mt-4">
              Loading purchases...
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-x-auto">

          <table className="min-w-full divide-y divide-gray-200">

            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Invoice
                </th>

                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Supplier
                </th>

                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Type
                </th>

                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Total
                </th>

                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Paid
                </th>

                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Due
                </th>

                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Payment
                </th>

                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Date
                </th>

                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-200">

              {filteredPurchases.map(purchase => {
                const items = purchase.items || [];

                const hasMaterial = items.some(
                  item => item.itemType === 'RawMaterial'
                );

                const hasBottle = items.some(
                  item => item.itemType === 'Bottle'
                );

                let typeLabel = 'Unknown';

                if (hasMaterial && hasBottle) {
                  typeLabel = 'Mixed';
                } else if (hasMaterial) {
                  typeLabel = 'Raw Material';
                } else if (hasBottle) {
                  typeLabel = 'Bottle';
                }

                const purchaseTotal = purchase.totalAmount != null
                  ? toNumber(purchase.totalAmount)
                  : items.reduce(
                      (total, item) => total + toNumber(item.totalCost),
                      0
                    );

                const paidAmount = getPaidAmount(purchase);
                const outstanding = getOutstandingAmount(purchase);
                const paymentStatus = getPaymentStatus(purchase);

                return (
                  <tr
                    key={purchase._id}
                    className="hover:bg-gray-50 transition"
                  >
                    <td className="px-4 py-4 font-medium text-gray-800 text-sm whitespace-nowrap">
                      {purchase.invoiceNo || '-'}
                    </td>

                    <td className="px-4 py-4 text-sm">
                      {purchase.supplier || '-'}
                    </td>

                    <td className="px-4 py-4">
                      <span
                        className={`px-2 py-1 rounded-full text-xs font-medium whitespace-nowrap ${
                          typeLabel === 'Raw Material'
                            ? 'bg-amber-100 text-amber-700'
                            : typeLabel === 'Bottle'
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {typeLabel}
                      </span>
                    </td>

                    <td className="px-4 py-4 text-right font-semibold text-gray-800 text-sm whitespace-nowrap">
                      ৳{formatMoney(purchaseTotal)}
                    </td>

                    <td className="px-4 py-4 text-right font-semibold text-green-600 text-sm whitespace-nowrap">
                      ৳{formatMoney(paidAmount)}
                    </td>

                    <td className="px-4 py-4 text-right font-semibold text-red-600 text-sm whitespace-nowrap">
                      ৳{formatMoney(outstanding)}
                    </td>

                    <td className="px-4 py-4 text-center">
                      <span
                        className={`inline-flex px-2.5 py-1 rounded-full border text-xs font-semibold whitespace-nowrap ${getPaymentStatusStyle(paymentStatus)}`}
                      >
                        {getPaymentStatusLabel(paymentStatus)}
                      </span>
                    </td>

                    <td className="px-4 py-4 text-gray-600 text-sm whitespace-nowrap">
                      {formatDate(purchase.purchaseDate)}
                    </td>

                    <td className="px-4 py-4 text-center">
                      <div className="flex justify-center items-center gap-2">

                        <button
                          onClick={() => viewDetails(purchase._id)}
                          className="text-blue-600 hover:text-blue-800 transition p-1"
                          title="View Details and Payments"
                        >
                          <Eye size={18} />
                        </button>

                        <button
                          onClick={() => openEditModal(purchase)}
                          className="text-amber-600 hover:text-amber-800 transition p-1"
                          title="Edit"
                        >
                          <Edit size={18} />
                        </button>

                        <button
                          onClick={() =>
                            handleDelete(
                              purchase._id,
                              purchase.invoiceNo
                            )
                          }
                          className="text-red-600 hover:text-red-800 transition p-1"
                          title="Delete"
                        >
                          <Trash2 size={18} />
                        </button>

                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredPurchases.length === 0 && (
                <tr>
                  <td
                    colSpan="9"
                    className="text-center py-8 text-gray-400"
                  >
                    No purchases found
                  </td>
                </tr>
              )}

            </tbody>
          </table>

        </div>
      )}

      {/* Purchase Details Modal */}
      {showDetailsModal && selectedPurchase && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-3 sm:p-5">
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-5 py-4">
              <div>
                <h2 className="text-xl font-bold text-gray-800">Purchase Details</h2>
                <p className="mt-1 text-sm text-gray-500">
                  {selectedPurchase.invoiceNo || 'Purchase'} · {selectedPurchase.supplier || 'No supplier'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDetailsModal(false)}
                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
                aria-label="Close purchase details"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-5 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border p-4">
                  <p className="text-xs uppercase tracking-wide text-gray-500">Purchase date</p>
                  <p className="mt-1 font-semibold text-gray-800">{formatDate(selectedPurchase.purchaseDate)}</p>
                </div>
                <div className="rounded-xl border p-4">
                  <p className="text-xs uppercase tracking-wide text-gray-500">Total amount</p>
                  <p className="mt-1 font-semibold text-gray-800">
                    ৳{formatMoney(selectedPurchase.totalAmount ?? (selectedPurchase.items || []).reduce((sum, item) => sum + toNumber(item.totalCost), 0))}
                  </p>
                </div>
                <div className="rounded-xl border p-4">
                  <p className="text-xs uppercase tracking-wide text-gray-500">Payment status</p>
                  <span className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${getPaymentStatusStyle(getPaymentStatus(selectedPurchase))}`}>
                    {getPaymentStatusLabel(getPaymentStatus(selectedPurchase))}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border">
                <table className="min-w-full divide-y divide-gray-200 text-sm">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-3 text-left font-semibold text-gray-600">Item</th>
                      <th className="px-4 py-3 text-left font-semibold text-gray-600">Type</th>
                      <th className="px-4 py-3 text-right font-semibold text-gray-600">Qty</th>
                      <th className="px-4 py-3 text-right font-semibold text-gray-600">Unit cost</th>
                      <th className="px-4 py-3 text-right font-semibold text-gray-600">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {(selectedPurchase.items || []).map((item, index) => (
                      <tr key={item._id || index}>
                        <td className="px-4 py-3 font-medium text-gray-800">
                          {getItemDisplayName(item.itemType, item.item)}
                        </td>
                        <td className="px-4 py-3 text-gray-600">
                          {item.itemType === 'RawMaterial' ? 'Raw Material' : 'Bottle'}
                        </td>
                        <td className="px-4 py-3 text-right text-gray-700">{toNumber(item.quantity)}</td>
                        <td className="px-4 py-3 text-right text-gray-700">৳{formatMoney(item.costPerUnit)}</td>
                        <td className="px-4 py-3 text-right font-semibold text-gray-800">৳{formatMoney(item.totalCost)}</td>
                      </tr>
                    ))}
                    {(!selectedPurchase.items || selectedPurchase.items.length === 0) && (
                      <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-400">No purchase items found.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-gray-50 p-4">
                  <p className="text-sm text-gray-500">Total</p>
                  <p className="mt-1 text-lg font-bold text-gray-800">
                    ৳{formatMoney(selectedPurchase.totalAmount ?? (selectedPurchase.items || []).reduce((sum, item) => sum + toNumber(item.totalCost), 0))}
                  </p>
                </div>
                <div className="rounded-xl bg-green-50 p-4">
                  <p className="text-sm text-green-700">Paid</p>
                  <p className="mt-1 text-lg font-bold text-green-700">৳{formatMoney(getPaidAmount(selectedPurchase))}</p>
                </div>
                <div className="rounded-xl bg-red-50 p-4">
                  <p className="text-sm text-red-700">Outstanding</p>
                  <p className="mt-1 text-lg font-bold text-red-700">৳{formatMoney(getOutstandingAmount(selectedPurchase))}</p>
                </div>
              </div>

              {selectedPurchase.notes && (
                <div>
                  <h3 className="mb-1 text-sm font-semibold text-gray-700">Purchase notes</h3>
                  <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-600 whitespace-pre-wrap">{selectedPurchase.notes}</p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                <div>
                  <h3 className="font-semibold text-gray-800">Supplier payments</h3>
                  <p className="text-xs text-gray-500">Payment records associated with this purchase.</p>
                </div>
                <button
                  type="button"
                  onClick={openPaymentForm}
                  disabled={getOutstandingAmount(selectedPurchase) <= 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <CreditCard size={17} /> Record payment
                </button>
              </div>

              <div className="overflow-x-auto rounded-xl border">
                <table className="min-w-full divide-y divide-gray-200 text-sm">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-3 text-left font-semibold text-gray-600">Date</th>
                      <th className="px-4 py-3 text-left font-semibold text-gray-600">Method</th>
                      <th className="px-4 py-3 text-left font-semibold text-gray-600">Note</th>
                      <th className="px-4 py-3 text-right font-semibold text-gray-600">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {(selectedPurchase.payments || []).map((payment, index) => (
                      <tr key={payment._id || index}>
                        <td className="px-4 py-3 text-gray-700">{formatDate(payment.paymentDate || payment.date)}</td>
                        <td className="px-4 py-3 text-gray-700">{payment.method || '-'}</td>
                        <td className="px-4 py-3 text-gray-600">{payment.note || '-'}</td>
                        <td className="px-4 py-3 text-right font-semibold text-green-700">৳{formatMoney(payment.amount)}</td>
                      </tr>
                    ))}
                    {(!selectedPurchase.payments || selectedPurchase.payments.length === 0) && (
                      <tr><td colSpan={4} className="px-4 py-6 text-center text-gray-400">No payment records available.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Standalone Supplier Payment Modal */}
      {showPaymentForm && selectedPurchase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-5">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div>
                <h2 className="text-lg font-bold text-gray-800">Record Supplier Payment</h2>
                <p className="mt-1 text-xs text-gray-500">{selectedPurchase.invoiceNo || 'Purchase'}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowPaymentForm(false)}
                disabled={paymentLoading}
                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
                aria-label="Close payment form"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handlePaymentSubmit} className="space-y-4 p-5">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-gray-50 p-3">
                  <p className="text-xs text-gray-500">Purchase total</p>
                  <p className="mt-1 font-bold text-gray-800">
                    ৳{formatMoney(selectedPurchase.totalAmount ?? (selectedPurchase.items || []).reduce((sum, item) => sum + toNumber(item.totalCost), 0))}
                  </p>
                </div>
                <div className="rounded-xl bg-red-50 p-3">
                  <p className="text-xs text-red-600">Outstanding</p>
                  <p className="mt-1 font-bold text-red-700">৳{formatMoney(getOutstandingAmount(selectedPurchase))}</p>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Payment amount (৳) *</label>
                <input
                  type="number"
                  min="0.01"
                  max={getOutstandingAmount(selectedPurchase)}
                  step="0.01"
                  required
                  value={paymentForm.amount}
                  onChange={event => setPaymentForm(previous => ({ ...previous, amount: event.target.value }))}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
                  placeholder="Enter amount"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Payment method *</label>
                  <select
                    value={paymentForm.method}
                    onChange={event => setPaymentForm(previous => ({ ...previous, method: event.target.value }))}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 outline-none focus:border-amber-500"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Mobile Banking">Mobile Banking</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Payment date *</label>
                  <input
                    type="date"
                    required
                    value={paymentForm.paymentDate}
                    onChange={event => setPaymentForm(previous => ({ ...previous, paymentDate: event.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Note (optional)</label>
                <textarea
                  rows={3}
                  value={paymentForm.note}
                  onChange={event => setPaymentForm(previous => ({ ...previous, note: event.target.value }))}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-amber-500"
                  placeholder="Add a payment reference or note"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setShowPaymentForm(false)}
                  disabled={paymentLoading}
                  className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={paymentLoading}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Wallet size={17} />
                  {paymentLoading ? 'Saving payment...' : 'Save payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Purchase Modal */}
      {showEditModal && editingPurchase && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-3 sm:p-5">
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-5 py-4">
              <div>
                <h2 className="text-xl font-bold text-gray-800">Edit Purchase</h2>
                <p className="mt-1 text-sm text-gray-500">{editingPurchase.invoiceNo || 'Purchase'}</p>
              </div>
              <button type="button" onClick={() => setShowEditModal(false)} disabled={editLoading} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100" aria-label="Close edit purchase">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-5 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Supplier</label>
                  <input
                    type="text"
                    value={editForm.supplier}
                    onChange={event => setEditForm(previous => ({ ...previous, supplier: event.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-amber-500"
                    placeholder="Supplier name"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Purchase date *</label>
                  <input
                    type="date"
                    required
                    value={editForm.purchaseDate}
                    onChange={event => setEditForm(previous => ({ ...previous, purchaseDate: event.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-gray-800">Purchase items</h3>
                <button type="button" onClick={addEditItem} className="inline-flex items-center gap-1 rounded-lg border border-amber-300 px-3 py-2 text-sm font-medium text-amber-700 hover:bg-amber-50">
                  <PlusCircle size={17} /> Add item
                </button>
              </div>

              <div className="space-y-3">
                {editForm.items.map((item, index) => {
                  const options = item.itemType === 'RawMaterial' ? allMaterials : allBottles;
                  return (
                    <div key={item._id || `new-${index}`} className="rounded-xl border border-gray-200 p-3">
                      <div className="mb-3 flex items-center justify-between">
                        <p className="text-sm font-semibold text-gray-700">Item {index + 1}</p>
                        <button
                          type="button"
                          onClick={() => removeEditItem(index)}
                          disabled={editForm.items.length === 1}
                          className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <MinusCircle size={16} /> Remove
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <label className="mb-1 block text-xs font-medium text-gray-600">Type</label>
                          <select value={item.itemType} onChange={event => updateEditItem(index, 'itemType', event.target.value)} className="w-full rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm">
                            <option value="RawMaterial">Raw Material</option>
                            <option value="Bottle">Bottle</option>
                          </select>
                        </div>
                        <div className="sm:col-span-1 lg:col-span-1">
                          <label className="mb-1 block text-xs font-medium text-gray-600">Inventory item *</label>
                          <select value={item.itemId} onChange={event => updateEditItem(index, 'itemId', event.target.value)} disabled={itemsLoading} className="w-full rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm">
                            <option value="">Select item</option>
                            {options.map(option => (
                              <option key={option._id} value={option._id}>
                                {option.sku ? `${option.sku} - ` : ''}{option.name || `${option.sizeMl || ''}ml ${option.type || 'Bottle'}`}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-gray-600">Quantity *</label>
                          <input type="number" min="0.01" step="any" value={item.quantity} onChange={event => updateEditItem(index, 'quantity', event.target.value)} className="w-full rounded-lg border border-gray-300 px-2 py-2 text-sm" />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-gray-600">Cost per unit (৳) *</label>
                          <input type="number" min="0.01" step="any" value={item.costPerUnit} onChange={event => updateEditItem(index, 'costPerUnit', event.target.value)} className="w-full rounded-lg border border-gray-300 px-2 py-2 text-sm" />
                        </div>
                      </div>
                      <p className="mt-3 text-right text-sm font-semibold text-gray-700">Line total: ৳{formatMoney(item.totalCost)}</p>
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Notes</label>
                <textarea rows={3} value={editForm.notes} onChange={event => setEditForm(previous => ({ ...previous, notes: event.target.value }))} className="w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-amber-500" placeholder="Optional purchase notes" />
              </div>

              <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setShowEditModal(false)} disabled={editLoading} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
                <button type="submit" disabled={editLoading} className="rounded-lg bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60">
                  {editLoading ? 'Updating...' : 'Save changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Excel / CSV Upload Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-3 sm:p-5">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div>
                <h2 className="text-xl font-bold text-gray-800">Upload Purchases</h2>
                <p className="mt-1 text-sm text-gray-500">Import purchase records from an Excel or CSV file.</p>
              </div>
              <button type="button" onClick={() => setShowUploadModal(false)} disabled={uploading} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100" aria-label="Close upload modal">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="space-y-4 p-5">
              <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-5">
                <label className="mb-2 block text-sm font-semibold text-gray-700">Select CSV / Excel file</label>
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={handleFileChange}
                  disabled={uploading}
                  className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-amber-100 file:px-4 file:py-2 file:font-semibold file:text-amber-800 hover:file:bg-amber-200"
                />
                {uploadFile && <p className="mt-2 text-xs text-green-700">Selected: {uploadFile.name}</p>}
              </div>

              <div className="rounded-xl bg-blue-50 p-4 text-sm text-blue-800">
                <p className="font-semibold">Required columns</p>
                <p className="mt-1">Item Type, SKU, Quantity, Cost per Unit</p>
                <p className="mt-2 text-xs text-blue-700">Optional columns: Invoice, Supplier, Date, Notes. Rows with the same invoice number are grouped into one purchase.</p>
              </div>

              {uploadResult && (
                <div className={`rounded-xl border p-4 ${uploadResult.success ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'}`}>
                  <div className="flex items-start gap-2">
                    {uploadResult.success ? <CheckCircle className="mt-0.5 text-green-600" size={19} /> : <AlertCircle className="mt-0.5 text-red-600" size={19} />}
                    <div className="min-w-0 flex-1">
                      <p className={`font-semibold ${uploadResult.success ? 'text-green-800' : 'text-red-800'}`}>
                        {uploadResult.message || (uploadResult.success ? 'Upload completed' : 'Upload failed')}
                      </p>
                      {uploadResult.data && (
                        <p className="mt-1 text-sm text-green-700">
                          Created: {uploadResult.data.created ?? uploadResult.data.createdCount ?? '—'}
                          {uploadResult.data.skipped !== undefined ? ` · Skipped: ${uploadResult.data.skipped}` : ''}
                        </p>
                      )}
                      {Array.isArray(uploadResult.errors) && uploadResult.errors.length > 0 && (
                        <div className="mt-3 max-h-40 overflow-y-auto rounded-lg bg-white/70 p-3">
                          <p className="mb-1 text-xs font-semibold text-gray-700">Row messages ({uploadResult.errors.length})</p>
                          <ul className="list-inside list-disc space-y-1 text-xs text-gray-600">
                            {uploadResult.errors.map((message, index) => <li key={index}>{typeof message === 'string' ? message : JSON.stringify(message)}</li>)}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setShowUploadModal(false)} disabled={uploading} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">Close</button>
                <button type="submit" disabled={uploading || !uploadFile} className="inline-flex items-center justify-center gap-2 rounded-lg bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50">
                  <Upload size={17} /> {uploading ? 'Uploading...' : 'Upload purchases'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PurchaseList;
