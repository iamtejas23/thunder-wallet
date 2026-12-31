import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  FlatList,
  PanResponder,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import * as Print from 'expo-print';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from './ThemeContext';
import Money from './Money';
import { FieldLabel, Input, Segmented, Sheet } from './Sheet';
import { T } from './Typography';
import { HIT, R, S } from './Tokens';
import { hasFraction, money, moneyCompact, moneyWhole, parseAmount, useCurrency } from './CurrencyContext';
import { deleteOldExports } from './ExportFiles';

// Formatters follow the user's currency preference (display only — never converts amounts).
const currency = money;
const compactCurrency = moneyCompact;


const filters = [
  { key: 'all', label: 'All', icon: 'apps-outline' },
  { key: 'income', label: 'Income', icon: 'trending-up-outline' },
  { key: 'expense', label: 'Expense', icon: 'trending-down-outline' },
];

const categoryConfig = {
  Food: { icon: 'restaurant', color: '#F87171' },
  Travel: { icon: 'airplane', color: '#4ECDC4' },
  Shopping: { icon: 'bag-handle', color: '#A78BFA' },
  Bills: { icon: 'document-text', color: '#FCD34D' },
  Salary: { icon: 'briefcase', color: '#34D399' },
  Health: { icon: 'medkit', color: '#F87171' },
  Entertainment: { icon: 'game-controller', color: '#FCD34D' },
  Rent: { icon: 'home', color: '#60A5FA' },
  Education: { icon: 'school', color: '#A78BFA' },
  Freelance: { icon: 'laptop', color: '#34D399' },
  Groceries: { icon: 'cart', color: '#FB923C' },
  Fuel: { icon: 'flame', color: '#F97316' },
  Savings: { icon: 'wallet', color: '#34D399' },
  Transport: { icon: 'car', color: '#4ECDC4' },
  Investment: { icon: 'trending-up', color: '#60A5FA' },
  Bonus: { icon: 'gift', color: '#FCD34D' },
  Other: { icon: 'ellipsis-horizontal-circle', color: '#94A3B8' },
};

const getCfg = (cat) => categoryConfig[cat] || categoryConfig.Other;

const OPEN_X = -128;
const SNAP_THRESHOLD = -52; // swipe past this → snap open

const toLocalDate = (value) => {
  const d = value instanceof Date ? value : new Date(value);
  return value !== null && value !== undefined && !Number.isNaN(d.getTime()) ? d : null;
};

const isValidDate = (value) => !!toLocalDate(value);

const normalizeNumber = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const isValidAmount = (value) => Number.isFinite(Number(value));

const csvEscape = (value, isNumeric = false) => {
  let text = String(value ?? '');
  if (!isNumeric && /^[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

const makeCsv = (transactions) => {
  const rows = [['date', 'type', 'amount', 'category', 'note', 'recurring']];
  transactions.forEach((tx) => {
    const amount = Number(tx.amount);
    if (!isValidDate(tx.date) || !Number.isFinite(amount)) return;
    const type = tx.type === 'income' || amount >= 0 ? 'income' : 'expense';
    rows.push([
      new Date(tx.date).toISOString(),
      type,
      Math.abs(amount).toString(),
      tx.category || 'Other',
      tx.note || '',
      tx.recurring || '',
    ]);
  });
  return `\uFEFF${rows.map((row) => row.map((cell, column) => csvEscape(cell, column === 2 && row !== rows[0])).join(',')).join('\r\n')}`;
};

const parseCsvRows = (source) => {
  const text = source.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', quoted = false, line = 1, rowLine = 1;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else { field += char; if (char === '\n') line += 1; }
    } else if (char === '"' && field.length === 0) quoted = true;
    else if (char === ',') { row.push(field); field = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      if (row.some((cell) => cell.trim())) rows.push({ cells: row, line: rowLine });
      row = [];
      if (char === '\n' || text[i] === '\n') line += 1;
      rowLine = line;
    } else field += char;
  }
  if (quoted) throw new Error('A quoted field is not closed.');
  row.push(field);
  if (row.some((cell) => cell.trim())) rows.push({ cells: row, line: rowLine });
  return rows;
};

const headerKey = (value) => value.trim().toLowerCase().replace(/[\s_-]+/g, '');
const findHeader = (headers, aliases) => headers.findIndex((key) => aliases.includes(key));

const parseCsvTransactions = (text) => {
  const rows = parseCsvRows(text);
  if (rows.length < 2) throw new Error('The CSV needs a header row and at least one transaction.');
  const headers = rows[0].cells.map(headerKey);
  const dateIdx = findHeader(headers, ['date', 'transactiondate', 'txndate', 'posteddate']);
  const amountIdx = findHeader(headers, ['amount', 'transactionamount']);
  const typeIdx = findHeader(headers, ['type', 'transactiontype']);
  const debitIdx = findHeader(headers, ['debit', 'debitamount', 'withdrawal', 'withdrawals']);
  const creditIdx = findHeader(headers, ['credit', 'creditamount', 'deposit', 'deposits']);
  const categoryIdx = findHeader(headers, ['category']);
  const noteIdx = findHeader(headers, ['note', 'description', 'memo', 'merchant', 'particulars']);
  const recurringIdx = findHeader(headers, ['recurring', 'frequency']);
  if (dateIdx < 0 || (amountIdx < 0 && debitIdx < 0 && creditIdx < 0)) {
    throw new Error('CSV needs a Date column and an Amount column (or Debit and Credit columns).');
  }

  const imported = [];
  const errors = [];
  rows.slice(1).forEach(({ cells, line }) => {
    const valueAt = (idx) => idx < 0 ? '' : (cells[idx] ?? '').trim();
    let date;
    const rawDate = valueAt(dateIdx);
    const dateParts = rawDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const isoDateParts = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateParts) {
      const [, day, month, year] = dateParts;
      date = new Date(Number(year), Number(month) - 1, Number(day));
      if (date.getFullYear() !== Number(year) || date.getMonth() !== Number(month) - 1 || date.getDate() !== Number(day)) date = null;
    } else if (isoDateParts) {
      const [, year, month, day] = isoDateParts;
      date = new Date(Number(year), Number(month) - 1, Number(day));
      if (date.getFullYear() !== Number(year) || date.getMonth() !== Number(month) - 1 || date.getDate() !== Number(day)) date = null;
    } else {
      const parsed = new Date(rawDate);
      if (rawDate && !Number.isNaN(parsed.getTime())) date = parsed;
    }

    // parseAmount handles symbols (₹ € £ C$ A$ CHF) and both decimal marks
    // ("1,234.56", "1.234,56", "12,50"); blank → NaN.
    let amount = amountIdx >= 0 ? parseAmount(valueAt(amountIdx)) : NaN;
    let typeText = valueAt(typeIdx).toLowerCase();
    if (!Number.isFinite(amount) && (debitIdx >= 0 || creditIdx >= 0)) {
      const credit = Math.abs(parseAmount(valueAt(creditIdx)) || 0);
      const debit = Math.abs(parseAmount(valueAt(debitIdx)) || 0);
      if (credit > 0 && debit === 0) { amount = credit; typeText = 'income'; }
      else if (debit > 0 && credit === 0) { amount = debit; typeText = 'expense'; }
      else amount = NaN;
    }
    const validType = !typeText || ['income', 'credit', 'deposit', 'expense', 'debit', 'withdrawal'].includes(typeText);
    const normalizedType = ['income', 'credit', 'deposit'].includes(typeText) ? 'income'
      : ['expense', 'debit', 'withdrawal'].includes(typeText) ? 'expense' : (amount < 0 ? 'expense' : 'income');
    const category = valueAt(categoryIdx).replace(/^'(?=[=+@\-\t\r])/, '') || 'Other';
    const note = valueAt(noteIdx).replace(/^'(?=[=+@\-\t\r])/, '');
    if (!date || !Number.isFinite(amount) || amount === 0 || !validType) {
      errors.push(line);
      return;
    }
    imported.push({
      id: `csv_${Date.now()}_${imported.length}_${Math.random().toString(36).slice(2, 8)}`,
      date: date.toISOString(),
      amount: normalizedType === 'expense' ? -Math.abs(amount) : Math.abs(amount),
      type: normalizedType,
      category,
      note,
      recurring: valueAt(recurringIdx) || null,
    });
  });
  if (errors.length) {
    const lines = errors.slice(0, 8).join(', ');
    const extra = errors.length > 8 ? `, +${errors.length - 8} more` : '';
    throw new Error(`Could not read transaction data on CSV row${errors.length === 1 ? '' : 's'} ${lines}${extra}. Fix the file and try again.`);
  }
  return imported;
};

const transactionFingerprint = (tx) => [
  localDateKey(tx.date), Number(tx.amount), (tx.category || 'Other').trim().toLowerCase(), (tx.note || '').trim().toLowerCase(),
].join('|');

const parseDateFilter = (value) => {
  if (!value.trim()) return null;
  const match = value.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  const [, dayText, monthText, yearText] = match;
  const date = new Date(Number(yearText), Number(monthText) - 1, Number(dayText));
  if (date.getFullYear() !== Number(yearText) || date.getMonth() !== Number(monthText) - 1 || date.getDate() !== Number(dayText)) return null;
  return `${yearText}-${monthText.padStart(2, '0')}-${dayText.padStart(2, '0')}`;
};

const localDateKey = (value) => {
  const date = toLocalDate(value);
  return date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` : null;
};

const getMonthInfoFromDate = (value) => {
  const d = toLocalDate(value);
  if (!d) return null;
  return {
    key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
    label: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
  };
};

const buildMonthGroupsFromTransactions = (source) => {
  const groups = {};
  source.forEach((t) => {
    const monthInfo = getMonthInfoFromDate(t?.date);
    if (!monthInfo) return;
    const { key, label } = monthInfo;
    if (!groups[key]) groups[key] = { key, label, items: [], income: 0, expense: 0 };
    groups[key].items.push(t);
    const amount = normalizeNumber(t.amount);
    if (amount >= 0) groups[key].income += amount;
    else groups[key].expense += Math.abs(amount);
  });
  return Object.values(groups).sort((a, b) => b.key.localeCompare(a.key));
};

const getUniqueExportPath = async (baseFileName) => {
  const fullBase = `${FileSystem.documentDirectory}${baseFileName}.pdf`;
  let candidate = fullBase;
  let attempt = 1;

  while (attempt < 100) {
    const info = await FileSystem.getInfoAsync(candidate).catch(() => ({ exists: false }));
    if (!info.exists) return candidate;
    candidate = `${FileSystem.documentDirectory}${baseFileName}-${attempt}.pdf`;
    attempt += 1;
  }

  return `${FileSystem.documentDirectory}${baseFileName}-${Date.now()}.pdf`;
};

function SwipeableRow({ children, onEdit, onDelete, style, accessibilityLabel }) {
  const { C } = useTheme();
  const translateX = useRef(new Animated.Value(0)).current;
  const isOpen = useRef(false);

  // Snap without bounce: the row settles, it does not wobble.
  const snapTo = (toValue) => Animated.spring(translateX, { toValue, useNativeDriver: true, bounciness: 0, speed: 24 }).start();
  const snapOpen = () => {
    isOpen.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    snapTo(OPEN_X);
  };
  const snapClose = () => {
    isOpen.current = false;
    snapTo(0);
  };

  const panResponder = useRef(
    PanResponder.create({
      // Claim the gesture only for clear horizontal swipes
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_, g) => {
        const base = isOpen.current ? OPEN_X : 0;
        // Only allow left swipe (negative direction), clamp to [OPEN_X, 0]
        translateX.setValue(Math.min(0, Math.max(OPEN_X, base + g.dx)));
      },
      onPanResponderRelease: (_, g) => {
        const base = isOpen.current ? OPEN_X : 0;
        const current = base + g.dx;
        // Snap based on position or fast flick velocity
        if (current < SNAP_THRESHOLD || g.vx < -0.4) snapOpen();
        else snapClose();
      },
      onPanResponderTerminate: () => snapClose(),
    })
  ).current;

  const action = (label, icon, bg, fg, fn) => (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ alignItems: 'center', backgroundColor: bg, gap: S.xxs, justifyContent: 'center', width: -OPEN_X / 2 }}
      onPress={() => { snapClose(); setTimeout(fn, 180); }}
    >
      <Ionicons name={icon} size={20} color={fg} />
      <Text style={[T.label, { color: fg }]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View
      style={[{ overflow: 'hidden' }, style]}
      // Screen readers get the actions without swiping.
      accessibilityActions={[{ name: 'edit', label: 'Edit' }, { name: 'delete', label: 'Delete' }]}
      onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'edit' ? onEdit() : onDelete())}
      accessible
      accessibilityLabel={accessibilityLabel}
    >
      {/* Actions sit behind the row */}
      <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', justifyContent: 'flex-end' }]}>
        {action('Edit', 'create-outline', C.cardInner, C.text1, onEdit)}
        {action('Delete', 'trash-outline', C.expense, C.onExpense, onDelete)}
      </View>

      {/* Row content: slides with the finger */}
      <Animated.View style={{ transform: [{ translateX }] }} {...panResponder.panHandlers}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => { if (isOpen.current) snapClose(); }}
          delayPressIn={60}
        >
          {children}
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const TransactionList = ({
  transactions = [],
  deleteTransaction,
  editTransaction,
  activeFilter,
  setActiveFilter,
  searchQuery,
  setSearchQuery,
  importTransactions,
  onClearAll,
  onAddEntry,
  headerExtra = null,
}) => {
  const { C } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [moreVisible, setMoreVisible] = useState(false);
  const { symbol: currencySymbol, code: walletCurrency } = useCurrency();
  const safeTransactions = Array.isArray(transactions) ? transactions : [];
  const [expandedMonths, setExpandedMonths] = useState(() => {
    const now = new Date();
    const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return new Set([key]);
  });
  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [isImporting, setIsImporting] = useState(false);

  const formatTs = (date) => {
    const d = toLocalDate(date);
    if (!d) return '—';
    return d.toLocaleString('en-IN', { day: 'numeric', hour: 'numeric', minute: 'numeric', month: 'short', year: 'numeric' });
  };

  const visible = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const from = parseDateFilter(dateFrom);
    const to = parseDateFilter(dateTo);
    const min = minAmount.trim() === '' ? null : parseAmount(minAmount);
    const max = maxAmount.trim() === '' ? null : parseAmount(maxAmount);
    const amountRangeValid = (min == null || (Number.isFinite(min) && min >= 0))
      && (max == null || (Number.isFinite(max) && max >= 0))
      && (min == null || max == null || min <= max);
    return safeTransactions.filter((t) => {
      const amount = normalizeNumber(t?.amount);
      const mf = activeFilter === 'all' || (activeFilter === 'income' && amount >= 0) || (activeFilter === 'expense' && amount < 0);
      const ms = !q || (t.category || '').toLowerCase().includes(q) || (t.note || '').toLowerCase().includes(q);
      const day = localDateKey(t.date);
      const dateMatches = (!from || (day != null && day >= from)) && (!to || (day != null && day <= to));
      const absoluteAmount = Math.abs(amount);
      const amountMatches = !amountRangeValid || ((min == null || absoluteAmount >= min) && (max == null || absoluteAmount <= max));
      return mf && ms && dateMatches && amountMatches;
    });
  }, [activeFilter, searchQuery, safeTransactions, dateFrom, dateTo, minAmount, maxAmount]);

  const invalidFrom = dateFrom.trim() !== '' && !parseDateFilter(dateFrom);
  const invalidTo = dateTo.trim() !== '' && !parseDateFilter(dateTo);
  const parsedMin = minAmount.trim() === '' ? null : parseAmount(minAmount);
  const parsedMax = maxAmount.trim() === '' ? null : parseAmount(maxAmount);
  const invalidAmountRange = (parsedMin != null && (!Number.isFinite(parsedMin) || parsedMin < 0))
    || (parsedMax != null && (!Number.isFinite(parsedMax) || parsedMax < 0))
    || (parsedMin != null && parsedMax != null && parsedMin > parsedMax);
  const hasAdvancedFilters = !!(dateFrom || dateTo || minAmount || maxAmount);

  const clearAdvancedFilters = () => {
    setDateFrom(''); setDateTo(''); setMinAmount(''); setMaxAmount('');
  };

  const handleExportCSV = async () => {
    const csv = makeCsv(visible);
    if (!csv.includes('\r\n')) { Alert.alert('Nothing to export', 'There are no matching transactions to export.'); return; }
    try {
      const dir = FileSystem.documentDirectory || FileSystem.cacheDirectory;
      if (!dir) throw new Error('No writable folder is available on this device.');
      await deleteOldExports();
      const path = `${dir}thunder-wallet-transactions-${Date.now()}.csv`;
      await FileSystem.writeAsStringAsync(path, csv, { encoding: FileSystem.EncodingType.UTF8 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(path, { mimeType: 'text/csv', dialogTitle: 'Export Thunder Wallet CSV' });
      } else {
        Alert.alert('CSV created', `The file was created in the app documents folder: ${path.split('/').pop()}`);
      }
    } catch (error) {
      Alert.alert('CSV export failed', error?.message || 'Could not create the CSV file.');
    }
  };

  const handleImportCSV = async () => {
    setIsImporting(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset?.uri || (asset.name && !asset.name.toLowerCase().endsWith('.csv'))) {
        throw new Error('Choose a .csv file to import.');
      }
      if (asset.size > 10 * 1024 * 1024) throw new Error('CSV files must be smaller than 10 MB.');
      const content = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.UTF8 });
      if (content.length > 10 * 1024 * 1024) throw new Error('CSV files must be smaller than 10 MB.');
      const parsed = parseCsvTransactions(content);
      const fingerprints = new Set(safeTransactions.map((tx) => {
        try { return transactionFingerprint(tx); } catch { return null; }
      }).filter(Boolean));
      const additions = [];
      let duplicates = 0;
      parsed.forEach((tx) => {
        const fingerprint = transactionFingerprint(tx);
        if (fingerprints.has(fingerprint)) duplicates += 1;
        else { fingerprints.add(fingerprint); additions.push(tx); }
      });
      const saveImport = async (items) => {
        try {
          await importTransactions?.(items);
          Alert.alert('Import complete', `${items.length} transaction${items.length === 1 ? '' : 's'} added.`);
        } catch (error) {
          Alert.alert('Import failed', error?.message || 'Could not save the imported transactions.');
        }
      };
      Alert.alert(
        'Review CSV import',
        duplicates
          ? `${parsed.length} rows found. ${duplicates} match existing or earlier rows (same calendar day, amount, category and note). Some may be legitimate repeat purchases. Choose how to handle them; existing transactions will stay in place.`
          : `${parsed.length} transactions will be added. Your existing transactions will stay in place.`,
        duplicates ? [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Skip exact matches', onPress: () => saveImport(additions) },
          { text: 'Import all', onPress: () => saveImport(parsed) },
        ] : [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Import transactions', onPress: () => saveImport(parsed) },
        ],
      );
    } catch (error) {
      Alert.alert('CSV import failed', error?.message || 'Could not read this CSV file.');
    } finally {
      setIsImporting(false);
    }
  };

  const summary = useMemo(() =>
    visible.reduce((s, t) => {
      const amount = normalizeNumber(t.amount);
      if (amount >= 0) s.income += amount;
      else s.expense += Math.abs(amount);
      return s;
    }, { income: 0, expense: 0 }),
  [visible]);
  const net = summary.income - summary.expense;

  const monthGroups = useMemo(() => buildMonthGroupsFromTransactions(visible), [visible]);
  const exportMonthGroups = useMemo(() => buildMonthGroupsFromTransactions(safeTransactions), [safeTransactions]);

  const toggleMonth = (key) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setExpandedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const generatePDF = async (sourceTransactions = safeTransactions, reportOptions = {}) => {
    const validSourceTransactions = Array.isArray(sourceTransactions)
      ? sourceTransactions.filter((t) => t && typeof t === 'object')
      : [];

    if (!validSourceTransactions.length) { Alert.alert('Nothing to export', 'Add a transaction first.'); return; }
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      const { monthKey, monthLabel } = reportOptions;
      const now = new Date();
      const monthParts = monthKey ? String(monthKey).split('-') : [];
      const parsedYear = Number(monthParts[0]);
      const parsedMonth = Number(monthParts[1]);
      const selectedMonthDate = monthKey && Number.isFinite(parsedYear) && Number.isFinite(parsedMonth)
        ? new Date(parsedYear, parsedMonth - 1, 1)
        : now;
      const selectedMonthLabel = monthLabel || selectedMonthDate.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
      const reportDate = now.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
      const curM = selectedMonthDate.getMonth();
      const curY = selectedMonthDate.getFullYear();
      const reportTitle = `${selectedMonthLabel} Financial Report`;

      const safeCategory = (value) => {
        const text = typeof value === 'string' ? value.trim() : '';
        return text || 'Other';
      };
      const safeNote = (value) => {
        const text = typeof value === 'string' ? value.trim() : '';
        return text || '—';
      };
      const validTransactions = validSourceTransactions.filter((t) => isValidDate(t.date) && isValidAmount(t.amount));

      if (!validTransactions.length) {
        Alert.alert('Nothing to export', 'No valid transactions are available for this month.');
        return;
      }

      const baseFileName = `thunder-wallet-${curY}-${String(curM + 1).padStart(2, '0')}`;
      await deleteOldExports();
      const dest = await getUniqueExportPath(baseFileName);
      const actualFileName = dest.split('/').pop();

      // ── Compute summary ─────────────────────────────────────────────────────
      const allIncome  = validTransactions.filter((t) => Number(t.amount) >= 0).reduce((s, t) => s + Number(t.amount), 0);
      const allExpense = validTransactions.filter((t) => Number(t.amount) < 0).reduce((s, t) => s + Math.abs(Number(t.amount)), 0);
      const mTx        = validTransactions.filter((t) => {
        const d = toLocalDate(t.date);
        return d && d.getMonth() === curM && d.getFullYear() === curY;
      });
      const mIncome    = mTx.filter((t) => Number(t.amount) >= 0).reduce((s, t) => s + Number(t.amount), 0);
      const mExpense   = mTx.filter((t) => Number(t.amount) < 0).reduce((s, t) => s + Math.abs(Number(t.amount)), 0);
      const savingsRate = mIncome > 0 ? Math.round(((mIncome - mExpense) / mIncome) * 100) : 0;

      // ── Category breakdown ──────────────────────────────────────────────────
      const catMap = {};
      validTransactions.filter((t) => Number(t.amount) < 0).forEach((t) => {
        const categoryName = safeCategory(t.category);
        catMap[categoryName] = (catMap[categoryName] || 0) + Math.abs(Number(t.amount));
      });
      const catRows = Object.entries(catMap).sort(([, a], [, b]) => b - a).slice(0, 8);

      // ── Format helpers ──────────────────────────────────────────────────────
      // Whole units unless the report contains amounts with cents/paise.
      const reportHasCents = validTransactions.some((t) => hasFraction(t.amount));
      const fmt = (n) => (reportHasCents ? money : moneyWhole).format(n);
      const fmtDate = (d) => {
        const dt = toLocalDate(d);
        return dt ? dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Invalid date';
      };
      const esc = (s) => String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

      // ── Category bar rows ───────────────────────────────────────────────────
      const maxCat = catRows[0]?.[1] || 1;
      const catHTML = catRows.map(([cat, amt]) => {
        const pct = allExpense > 0 ? Math.round((amt / allExpense) * 100) : 0;
        const barW = Math.round((amt / maxCat) * 100);
        return `
          <div class="cat-row">
            <div class="cat-meta">
              <span class="cat-name">${esc(cat)}</span>
              <span class="cat-amt">${fmt(amt)} <span class="cat-pct">${pct}%</span></span>
            </div>
            <div class="bar-bg"><div class="bar-fill" style="width:${barW}%"></div></div>
          </div>`;
      }).join('');

      // ── Transaction table rows ──────────────────────────────────────────────
      const txHTML = [...validTransactions]
        .sort((a, b) => (toLocalDate(b.date)?.getTime() || 0) - (toLocalDate(a.date)?.getTime() || 0))
        .map((t, i) => {
          const amount = Number(t.amount);
          const isIncome = amount >= 0;
          const rowBg = i % 2 === 0 ? '#F8FAFC' : '#FFFFFF';
          return `
            <tr style="background:${rowBg}">
              <td>${fmtDate(t.date)}</td>
              <td><span class="badge ${isIncome ? 'badge-in' : 'badge-ex'}">${isIncome ? 'Income' : 'Expense'}</span></td>
              <td>${esc(safeCategory(t.category))}</td>
              <td>${esc(safeNote(t.note))}</td>
              <td class="${isIncome ? 'amt-in' : 'amt-ex'}">${isIncome ? '+' : '-'}${fmt(Math.abs(amount))}</td>
            </tr>`;
        }).join('');

      // ── HTML template ───────────────────────────────────────────────────────
      const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<style>
  /* Printed statement: white paper, ink text, one gold rule. Fixed colours (paper is always white). */
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; background: #fff; color: #12151C; font-size: 12px; font-variant-numeric: tabular-nums; }

  .page-header { padding: 36px 40px 20px; display: flex; align-items: flex-end; justify-content: space-between; border-bottom: 2px solid #E8B93A; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand-icon { width: 32px; height: 32px; border-radius: 8px; background: #12151C; color: #E8B93A; display: flex; align-items: center; justify-content: center; font-size: 16px; font-weight: 700; }
  .brand-name { color: #12151C; font-size: 18px; font-weight: 600; letter-spacing: -0.2px; }
  .brand-sub  { color: #5A6170; font-size: 11px; margin-top: 2px; }
  .report-meta { text-align: right; }
  .report-title { color: #12151C; font-size: 14px; font-weight: 600; }
  .report-date  { color: #5A6170; font-size: 11px; margin-top: 4px; }

  .body { padding: 28px 40px; }

  .section-title { font-size: 13px; font-weight: 600; color: #12151C; margin-bottom: 10px; margin-top: 28px; }
  .section-title:first-child { margin-top: 0; }

  .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); border: 1px solid #E5E7EB; border-radius: 8px; }
  .stat-card { padding: 14px 16px; }
  .stat-card + .stat-card { border-left: 1px solid #E5E7EB; }
  .stat-label { font-size: 11px; color: #5A6170; }
  .stat-value { font-size: 17px; font-weight: 600; margin-top: 4px; color: #12151C; }
  .stat-sub   { font-size: 10px; color: #676D7B; margin-top: 3px; }
  .card-income, .card-expense, .card-balance, .card-savings { background: #fff; }
  .col-income  { color: #1E7350; }
  .col-expense { color: #B03A32; }
  .col-balance { color: #12151C; }
  .col-savings { color: #12151C; }

  .month-strip { border: 1px solid #E5E7EB; border-radius: 8px; padding: 14px 16px; display: flex; margin-bottom: 4px; }
  .month-stat { flex: 1; text-align: left; }
  .month-stat + .month-stat { border-left: 1px solid #E5E7EB; padding-left: 16px; }
  .month-stat-label { font-size: 11px; color: #5A6170; }
  .month-stat-val   { font-size: 15px; font-weight: 600; margin-top: 3px; }

  .cat-row { margin-bottom: 10px; }
  .cat-meta { display: flex; justify-content: space-between; margin-bottom: 5px; }
  .cat-name { font-size: 12px; color: #12151C; }
  .cat-amt  { font-size: 12px; font-weight: 600; color: #12151C; }
  .cat-pct  { font-size: 11px; color: #676D7B; }
  .bar-bg   { background: #F1F2F4; border-radius: 2px; height: 4px; overflow: hidden; }
  .bar-fill { background: #12151C; border-radius: 2px; height: 4px; }

  table { width: 100%; border-collapse: collapse; }
  thead tr { background: #fff; }
  thead th { color: #5A6170; font-size: 11px; font-weight: 500; padding: 8px 10px; text-align: left; border-bottom: 1px solid #12151C; }
  tbody td { padding: 8px 10px; font-size: 12px; color: #12151C; border-bottom: 1px solid #EEF0F2; vertical-align: middle; }
  .badge { font-size: 11px; font-weight: 500; padding: 0; }
  .badge-in  { color: #1E7350; background: none; }
  .badge-ex  { color: #5A6170; background: none; }
  .amt-in  { color: #1E7350; font-weight: 600; text-align: right; }
  .amt-ex  { color: #12151C; font-weight: 600; text-align: right; }

  .footer { margin-top: 32px; padding-top: 16px; border-top: 1px solid #E5E7EB; display: flex; justify-content: space-between; align-items: center; }
  .footer-left  { font-size: 11px; color: #5A6170; }
  .footer-right { font-size: 10px; color: #676D7B; }
</style>
</head>
<body>

  <!-- Page header -->
  <div class="page-header">
    <div class="brand">
      <div class="brand-icon">T</div>
      <div>
        <div class="brand-name">Thunder Wallet</div>
        <div class="brand-sub">Statement</div>
      </div>
    </div>
    <div class="report-meta">
      <div class="report-title">${reportTitle}</div>
      <div class="report-date">Generated ${reportDate}</div>
    </div>
  </div>

  <div class="body">

    <!-- Monthly summary -->
    <div class="section-title">Overview</div>
    <div class="summary-grid">
      <div class="stat-card card-income">
        <div class="stat-label">Total income</div>
        <div class="stat-value col-income">${fmt(allIncome)}</div>
        <div class="stat-sub">${validTransactions.filter((t) => Number(t.amount) >= 0).length} entries</div>
      </div>
      <div class="stat-card card-expense">
        <div class="stat-label">Total spent</div>
        <div class="stat-value col-expense">${fmt(allExpense)}</div>
        <div class="stat-sub">${validTransactions.filter((t) => Number(t.amount) < 0).length} entries</div>
      </div>
      <div class="stat-card card-balance">
        <div class="stat-label">Net balance</div>
        <div class="stat-value col-balance">${fmt(allIncome - allExpense)}</div>
        <div class="stat-sub">${validTransactions.length} total entries</div>
      </div>
      <div class="stat-card card-savings">
        <div class="stat-label">Saved this month</div>
        <div class="stat-value col-savings">${savingsRate}%</div>
        <div class="stat-sub">of monthly income</div>
      </div>
    </div>

    <!-- Selected month summary -->
    <div class="section-title">${selectedMonthLabel}</div>
    <div class="month-strip">
      <div class="month-stat">
        <div class="month-stat-label">Income</div>
        <div class="month-stat-val col-income">${fmt(mIncome)}</div>
      </div>
      <div class="month-stat">
        <div class="month-stat-label">Spent</div>
        <div class="month-stat-val col-expense">${fmt(mExpense)}</div>
      </div>
      <div class="month-stat">
        <div class="month-stat-label">Saved</div>
        <div class="month-stat-val col-savings">${fmt(mIncome - mExpense)}</div>
      </div>
      <div class="month-stat">
        <div class="month-stat-label">Transactions</div>
        <div class="month-stat-val col-balance">${mTx.length}</div>
      </div>
    </div>

    ${catRows.length ? `
    <!-- Category breakdown -->
    <div class="section-title">Spending by category</div>
    ${catHTML}
    ` : ''}

    <!-- Transaction history -->
    <div class="section-title">Transactions</div>
    <table>
      <thead>
        <tr>
          <th>Date</th><th>Type</th><th>Category</th><th>Note</th><th style="text-align:right">Amount</th>
        </tr>
      </thead>
      <tbody>${txHTML}</tbody>
    </table>

    <!-- Footer -->
    <div class="footer">
      <div class="footer-left">Thunder Wallet. Data is stored only on this device.</div>
      <div class="footer-right">${actualFileName}</div>
    </div>

  </div>
</body>
</html>`;

      const { uri } = await Print.printToFileAsync({ html, base64: false });
      await FileSystem.moveAsync({ from: uri, to: dest });

      if (await Sharing.isAvailableAsync()) {
        try {
          await Sharing.shareAsync(dest, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
        } catch (shareErr) {
          Alert.alert('PDF saved', `The PDF was saved as ${actualFileName}, but sharing failed. ${shareErr.message || 'Please try again manually.'}`);
        }
      } else {
        Alert.alert('PDF saved', `Report saved to app documents as ${actualFileName}`);
      }
    } catch (err) {
      Alert.alert('Export failed', err.message || 'Could not generate PDF.');
    }
  };

  const handleExportPDF = () => {
    if (!exportMonthGroups.length) {
      Alert.alert('Nothing to export', 'Add a transaction first.');
      return;
    }

    setExportModalVisible(true);
  };

  const handleSelectExportMonth = (group) => {
    setExportModalVisible(false);
    generatePDF(group.items, { monthKey: group.key, monthLabel: group.label });
  };

  const shareSummary = async () => {
    if (!safeTransactions.length) { Alert.alert('Nothing to share', 'Add a transaction first.'); return; }
    const now = new Date();
    const monthLabel = now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const thisMonth = safeTransactions.filter((t) => {
      const d = toLocalDate(t.date);
      return d && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    });
    const mIncome = thisMonth.filter((t) => normalizeNumber(t.amount) >= 0).reduce((s, t) => s + normalizeNumber(t.amount), 0);
    const mExpense = thisMonth.filter((t) => normalizeNumber(t.amount) < 0).reduce((s, t) => s + Math.abs(normalizeNumber(t.amount)), 0);
    const savingsRate = mIncome > 0 ? Math.round(((mIncome - mExpense) / mIncome) * 100) : 0;
    const msg = [
      `Thunder Wallet: ${monthLabel}`,
      ``,
      `Income: ${currency.format(mIncome)}`,
      `Spent: ${currency.format(mExpense)}`,
      `Saved: ${savingsRate}% of income`,
      ``,
      `Tracked with Thunder Wallet`,
    ].join('\n');
    try { await Share.share({ message: msg }); }
    catch (err) { Alert.alert('Share failed', err.message); }
  };

  const confirmDelete = (id) => {
    if (!id) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert('Delete transaction?', 'This entry will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteTransaction(id) },
    ]);
  };

  // Run an action after the More sheet has closed (two modals must not overlap).
  const fromMore = (fn) => () => { setMoreVisible(false); setTimeout(fn, 320); };
  const moreActions = [
    { label: 'Export PDF report', icon: 'document-text-outline', onPress: handleExportPDF },
    { label: hasAdvancedFilters || activeFilter !== 'all' || searchQuery ? 'Export these entries as CSV' : 'Export as CSV', icon: 'download-outline', onPress: handleExportCSV },
    { label: isImporting ? 'Importing…' : 'Import from CSV', icon: 'document-attach-outline', onPress: handleImportCSV, disabled: isImporting },
    { label: "Share this month's summary", icon: 'share-outline', onPress: shareSummary },
    ...(onClearAll ? [{ label: 'Delete all entries', icon: 'trash-outline', onPress: onClearAll, destructive: true }] : []),
  ];

  const renderTxRow = (item, { first, last }) => {
    const amount = normalizeNumber(item.amount);
    const isIncome = amount >= 0;
    const cfg = getCfg(item.category || 'Other');
    const foreign = typeof item.currency === 'string' && item.currency !== walletCurrency;
    const label = `${item.category || 'Other'}, ${isIncome ? 'income' : 'expense'} ${currency.format(Math.abs(amount))}, ${formatTs(item.date)}${item.note ? `, ${item.note}` : ''}`;
    return (
      <SwipeableRow
        key={item.id}
        accessibilityLabel={label}
        onEdit={() => editTransaction(item)}
        onDelete={() => confirmDelete(item.id)}
        style={[
          styles.groupSide,
          first && styles.groupTop,
          last && styles.groupBottom,
        ]}
      >
        <View style={styles.txRow}>
          {!first && <View style={styles.txDivider} />}
          <Ionicons name={cfg.icon} size={20} color={C.text2} style={styles.txIcon} />
          <View style={{ flex: 1 }}>
            <View style={styles.txTopRow}>
              <Text style={[T.body, { color: C.text1, flex: 1 }]} numberOfLines={1}>{item.note || item.category || 'Other'}</Text>
              <Money value={isIncome ? Math.abs(amount) : -Math.abs(amount)} variant="amount" color={isIncome ? C.income : C.text1} signed />
            </View>
            <View style={styles.txMetaRow}>
              <Text style={[T.caption, { color: C.text3 }]} numberOfLines={1}>
                {item.note ? `${item.category || 'Other'} · ` : ''}{formatTs(item.date)}
              </Text>
              {/* Captured in another currency: say so, since the amount is shown (not converted) in the wallet's currency. */}
              {foreign && (
                <Text accessibilityLabel={`Paid in ${item.currency}, not converted`} style={[T.caption, { color: C.text2 }]}>· {item.currency}, not converted</Text>
              )}
              {!!item.recurring && (
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: 3 }}>
                  <Ionicons name="repeat" size={12} color={C.text2} />
                  <Text style={[T.caption, { color: C.text2 }]}>{item.recurring}</Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </SwipeableRow>
    );
  };

  const listData = [];
  monthGroups.forEach((group) => {
    listData.push({ type: 'monthHeader', group });
    if (expandedMonths.has(group.key)) {
      group.items.forEach((item, i) => listData.push({ type: 'tx', item, first: i === 0, last: i === group.items.length - 1 }));
    }
  });

  const renderItem = ({ item: row }) => {
    if (row.type === 'tx') return renderTxRow(row.item, row);

    if (row.type === 'monthHeader') {
      const { group } = row;
      const isExp = expandedMonths.has(group.key);
      const groupNet = group.income - group.expense;
      return (
        <TouchableOpacity
          style={styles.monthHeader}
          onPress={() => toggleMonth(group.key)}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityState={{ expanded: isExp }}
          accessibilityLabel={`${group.label}, ${group.items.length} entries, net ${currency.format(groupNet)}`}
        >
          <View style={{ flex: 1 }}>
            <Text style={[T.headline, { color: C.text1 }]}>{group.label}</Text>
            <Text style={[T.caption, { color: C.text2, fontVariant: ['tabular-nums'], marginTop: 2 }]}>
              {group.items.length} {group.items.length === 1 ? 'entry' : 'entries'} · In {compactCurrency.format(group.income)} · Out {compactCurrency.format(group.expense)}
            </Text>
          </View>
          <Money value={groupNet} variant="amount" color={groupNet >= 0 ? C.income : C.text1} signed compact />
          <Ionicons name={isExp ? 'chevron-up' : 'chevron-down'} size={16} color={C.text3} />
        </TouchableOpacity>
      );
    }

    return null;
  };

  // Rendered as an element (not a nested component) so the search field keeps
  // focus while typing.
  const listHeader = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" style={[T.title, { color: C.text1 }]}>Activity</Text>
        <TouchableOpacity
          onPress={() => setMoreVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="More actions: export, import, share"
          style={styles.moreBtn}
        >
          <Ionicons name="ellipsis-horizontal" size={22} color={C.text1} />
        </TouchableOpacity>
      </View>

      {headerExtra}

      <Input
        icon="search-outline"
        placeholder="Search category or note"
        value={searchQuery}
        onChangeText={setSearchQuery}
        returnKeyType="search"
        accessibilityLabel="Search entries"
        style={{ marginTop: S.md }}
      />

      <View style={{ marginTop: S.sm }}>
        <Segmented
          options={filters.map((f) => ({ value: f.key, label: f.key === 'expense' ? 'Expenses' : f.label }))}
          value={activeFilter}
          onChange={(key) => { Haptics.selectionAsync(); setActiveFilter(key); }}
        />
      </View>

      <View style={styles.filterBar}>
        <TouchableOpacity
          style={styles.filterToggle}
          onPress={() => setFiltersExpanded((expanded) => !expanded)}
          accessibilityRole="button"
          accessibilityState={{ expanded: filtersExpanded }}
          accessibilityLabel="Date and amount filters"
        >
          <Text style={[T.bodyStrong, { color: hasAdvancedFilters ? C.accent : C.text2 }]}>
            {hasAdvancedFilters ? 'Date and amount filters on' : 'Date and amount'}
          </Text>
          <Ionicons name={filtersExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={hasAdvancedFilters ? C.accent : C.text2} />
        </TouchableOpacity>
        {hasAdvancedFilters && (
          <TouchableOpacity onPress={clearAdvancedFilters} hitSlop={8} style={styles.clearBtn} accessibilityRole="button" accessibilityLabel="Clear date and amount filters">
            <Text style={[T.bodyStrong, { color: C.accent }]}>Clear</Text>
          </TouchableOpacity>
        )}
      </View>

      {filtersExpanded && (
        <View style={styles.filterPanel}>
          <FieldLabel>Dates (DD/MM/YYYY)</FieldLabel>
          <View style={styles.fieldRow}>
            <Input style={{ flex: 1 }} placeholder="From" value={dateFrom} onChangeText={setDateFrom} keyboardType="numbers-and-punctuation" maxLength={10} invalid={invalidFrom} accessibilityLabel="From date" />
            <Input style={{ flex: 1 }} placeholder="To" value={dateTo} onChangeText={setDateTo} keyboardType="numbers-and-punctuation" maxLength={10} invalid={invalidTo} accessibilityLabel="To date" />
          </View>
          {(invalidFrom || invalidTo) && <Text style={[T.caption, styles.fieldError]}>Enter dates as DD/MM/YYYY.</Text>}
          {parseDateFilter(dateFrom) && parseDateFilter(dateTo) && parseDateFilter(dateFrom) > parseDateFilter(dateTo) && (
            <Text style={[T.caption, styles.fieldError]}>The start date must be on or before the end date.</Text>
          )}
          <View style={{ marginTop: S.md }}>
            <FieldLabel>Amount ({currencySymbol})</FieldLabel>
            <View style={styles.fieldRow}>
              <Input style={{ flex: 1 }} placeholder="Minimum" value={minAmount} onChangeText={setMinAmount} keyboardType="decimal-pad" invalid={invalidAmountRange} accessibilityLabel="Minimum amount" />
              <Input style={{ flex: 1 }} placeholder="Maximum" value={maxAmount} onChangeText={setMaxAmount} keyboardType="decimal-pad" invalid={invalidAmountRange} accessibilityLabel="Maximum amount" />
            </View>
          </View>
          {invalidAmountRange && <Text style={[T.caption, styles.fieldError]}>Use positive amounts, with the minimum no higher than the maximum.</Text>}
        </View>
      )}

      {visible.length > 0 && (
        <Text style={[T.caption, { color: C.text2, fontVariant: ['tabular-nums'], marginTop: S.md }]}>
          {visible.length} {visible.length === 1 ? 'entry' : 'entries'} · In {compactCurrency.format(summary.income)} · Out {compactCurrency.format(summary.expense)} · Net {net < 0 ? '−' : ''}{compactCurrency.format(Math.abs(net))}
        </Text>
      )}
      {visible.length > 0 && (
        <Text style={[T.caption, { color: C.text3, marginTop: 2 }]}>Swipe left on an entry to edit or delete it.</Text>
      )}
    </View>
  );

  const listEmpty = (() => {
    const filteredEmpty = safeTransactions.length > 0 && visible.length === 0;
    const invalidDateEmpty = !filteredEmpty && visible.length > 0 && monthGroups.length === 0;
    const text = filteredEmpty
      ? 'No entries match these filters.'
      : invalidDateEmpty
        ? 'Some entries have an invalid date. Edit them to show them here.'
        : 'No entries yet.';
    const action = filteredEmpty
      ? { label: 'Clear filters', onPress: () => { setSearchQuery(''); setActiveFilter('all'); clearAdvancedFilters(); } }
      : !invalidDateEmpty && onAddEntry
        ? { label: 'Add expense', onPress: onAddEntry }
        : null;
    return (
      <View style={styles.empty}>
        <Text style={[T.body, { color: C.text2, flex: 1 }]}>{text}</Text>
        {action && (
          <TouchableOpacity onPress={action.onPress} accessibilityRole="button" style={styles.emptyAction}>
            <Text style={[T.bodyStrong, { color: C.accent }]}>{action.label}</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  })();

  return (
    <>
      <FlatList
        data={listData}
        keyExtractor={(row, i) => row.type + (row.item?.id || row.group?.key || i)}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
      />

      {/* More actions */}
      <Sheet visible={moreVisible} onClose={() => setMoreVisible(false)} title="Activity">
        {moreActions.map((a, i) => (
          <TouchableOpacity
            key={a.label}
            accessibilityRole="button"
            disabled={a.disabled}
            onPress={fromMore(a.onPress)}
            style={[styles.sheetRow, i > 0 && styles.sheetRowDivider, a.disabled && { opacity: 0.45 }]}
          >
            <Ionicons name={a.icon} size={20} color={a.destructive ? C.expense : C.text2} />
            <Text style={[T.body, { color: a.destructive ? C.expense : C.text1, flex: 1 }]}>{a.label}</Text>
          </TouchableOpacity>
        ))}
      </Sheet>

      {/* PDF: choose a month */}
      <Sheet visible={exportModalVisible} onClose={() => setExportModalVisible(false)} title="Export report" subtitle="Choose a month." maxHeight="75%">
        <FlatList
          data={exportMonthGroups}
          keyExtractor={(group) => group.key}
          renderItem={({ item, index }) => (
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.sheetRow, index > 0 && styles.sheetRowDivider]}
              onPress={() => handleSelectExportMonth(item)}
            >
              <Text style={[T.body, { color: C.text1, flex: 1 }]}>{item.label}</Text>
              <Text style={[T.caption, { color: C.text3 }]}>{item.items.length} {item.items.length === 1 ? 'entry' : 'entries'}</Text>
              <Ionicons name="chevron-forward" size={16} color={C.text3} />
            </TouchableOpacity>
          )}
        />
      </Sheet>
    </>
  );
};

const makeStyles = (C) => StyleSheet.create({
  listContent: { paddingBottom: 120, paddingHorizontal: S.gutter },
  header: { paddingBottom: S.xs, paddingTop: S.md },
  titleRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: S.md, minHeight: HIT },
  moreBtn: { alignItems: 'center', height: HIT, justifyContent: 'center', marginRight: -S.sm, width: HIT },
  filterBar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: S.xxs },
  filterToggle: { alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: HIT },
  clearBtn: { justifyContent: 'center', minHeight: HIT, paddingLeft: S.sm },
  filterPanel: { marginTop: S.xxs },
  fieldRow: { flexDirection: 'row', gap: S.xs },
  fieldError: { color: C.expense, marginTop: S.xxs },
  monthHeader: { alignItems: 'center', flexDirection: 'row', gap: S.sm, marginTop: S.xl, minHeight: 56, paddingBottom: S.xs },
  // Entries of one month read as one grouped surface: sides on every row,
  // rounded top on the first and rounded bottom on the last.
  groupSide: { backgroundColor: C.card, borderColor: C.border, borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth },
  groupTop: { borderTopLeftRadius: R.md, borderTopRightRadius: R.md, borderTopWidth: StyleSheet.hairlineWidth },
  groupBottom: { borderBottomLeftRadius: R.md, borderBottomRightRadius: R.md, borderBottomWidth: StyleSheet.hairlineWidth },
  txRow: { alignItems: 'center', backgroundColor: C.card, flexDirection: 'row', minHeight: 64, paddingHorizontal: S.md, paddingVertical: S.sm },
  txDivider: { backgroundColor: C.divider, height: StyleSheet.hairlineWidth, left: S.md + 24 + S.sm, position: 'absolute', right: 0, top: 0 },
  txIcon: { marginRight: S.sm, textAlign: 'center', width: 24 },
  txTopRow: { alignItems: 'baseline', flexDirection: 'row', gap: S.xs, justifyContent: 'space-between' },
  txMetaRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  empty: { alignItems: 'center', backgroundColor: C.card, borderColor: C.border, borderRadius: R.md, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: S.sm, marginTop: S.md, minHeight: 56, paddingHorizontal: S.md, paddingVertical: S.xs },
  emptyAction: { justifyContent: 'center', minHeight: HIT },
  sheetRow: { alignItems: 'center', flexDirection: 'row', gap: S.sm, minHeight: 52 },
  sheetRowDivider: { borderTopColor: C.divider, borderTopWidth: StyleSheet.hairlineWidth },
});

export default TransactionList;
