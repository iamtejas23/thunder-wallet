import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FontAwesome5, Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { darkColors, useTheme, useThemedStyles } from './ThemeContext';
import { getCurrencySymbol, moneyAuto, parseAmount, useCurrency } from './CurrencyContext';
import MeshBackground from './MeshBackground';
import Money from './Money';
import { Font, T } from './Typography';
import { HIT, R, S, elevation, hitSlop } from './Tokens';
import { Button, Chip, FieldLabel, Input, Segmented, Sheet } from './Sheet';

// ─── Constants ────────────────────────────────────────────────────────────────

// Follows the user's currency preference (display only). Whole amounts show no
// decimals; amounts with cents (e.g. 9.99 subscriptions) keep them.
const currency = moneyAuto;

export const BILLS_KEY = 'bills_v2';

const BILL_PRESETS = [
  // ── Streaming / Entertainment ──────────────────────────────────────────────
  { name: 'Netflix',      icon: 'tv',              color: '#E50914', category: 'Entertainment', brandLetter: 'N',   letterColor: '#fff', letterBg: '#E50914' },
  { name: 'Spotify',      icon: 'musical-notes',   color: '#1DB954', category: 'Entertainment', fa5Brand: 'spotify' },
  { name: 'Amazon Prime', icon: 'cart',            color: '#00A8E1', category: 'Entertainment', fa5Brand: 'amazon' },
  { name: 'Hotstar',      icon: 'play-circle',     color: '#1F80E0', category: 'Entertainment', brandLetter: 'HS',  letterColor: '#fff', letterBg: '#1F3781' },
  { name: 'Jio',          icon: 'phone-portrait',  color: '#00549A', category: 'Bills',         brandLetter: 'Jio', letterColor: '#fff', letterBg: '#00549A' },
  { name: 'YouTube',      icon: 'logo-youtube',    color: '#FF0000', category: 'Entertainment', fa5Brand: 'youtube' },
  { name: 'Apple TV+',    icon: 'logo-apple',      color: '#1c1c1e', category: 'Entertainment', fa5Brand: 'apple' },
  { name: 'SonyLIV',      icon: 'tv',              color: '#FF5500', category: 'Entertainment', brandLetter: 'SL',  letterColor: '#fff', letterBg: '#FF5500' },
  { name: 'ZEE5',         icon: 'play',            color: '#6734D1', category: 'Entertainment', brandLetter: 'Z5',  letterColor: '#fff', letterBg: '#6734D1' },
  { name: 'ChatGPT',      icon: 'chatbubbles',     color: '#10A37F', category: 'Entertainment', brandLetter: 'AI',  letterColor: '#fff', letterBg: '#10A37F' },
  // ── Utilities & Bills ──────────────────────────────────────────────────────
  { name: 'Electricity',  icon: 'flash',           color: '#FCD34D', category: 'Bills' },
  { name: 'Water',        icon: 'water',           color: '#60A5FA', category: 'Bills' },
  { name: 'Internet',     icon: 'wifi',            color: '#A78BFA', category: 'Bills' },
  { name: 'Phone',        icon: 'phone-portrait',  color: '#94A3B8', category: 'Bills' },
  { name: 'Gas',          icon: 'flame',           color: '#F97316', category: 'Bills' },
  { name: 'Insurance',    icon: 'shield-checkmark',color: '#14B8A6', category: 'Health' },
  { name: 'Credit Card',  icon: 'card',            color: '#F87171', category: 'Bills' },
  { name: 'Gym',          icon: 'barbell',         color: '#C084FC', category: 'Health' },
  { name: 'Rent',         icon: 'home',            color: '#38BDF8', category: 'Rent' },
  { name: 'EMI',          icon: 'cash',            color: '#34D399', category: 'Bills' },
  { name: 'Custom',       icon: 'receipt',         color: '#94A3B8', category: 'Bills' },
];

function currentMonthKey() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
}

// ─── Core billing period calculator ────────────────────────────────────────────
function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getDayBasedBillingPeriod(bill) {
  const cycleDays = Math.max(1, Number(bill.cycle) || 1);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const created = new Date(bill.createdAt || now);
  let due = new Date(created.getFullYear(), created.getMonth(), created.getDate());
  if (!isFinite(due.getTime())) due = new Date(today);

  let lastUnpaidDue = null;
  let lastUnpaidKey = null;

  for (let i = 0; i < 2000; i++) {
    const key = dateKey(due);

    if (due >= today) {
      if (lastUnpaidDue) return { status: 'overdue', dueDate: lastUnpaidDue, periodKey: lastUnpaidKey, daysUntil: 0 };
      if (bill.paidMonths?.[key]) return { status: 'paid', dueDate: due, periodKey: key, daysUntil: Math.round((due - today) / 86400000) };
      const daysUntil = Math.round((due - today) / 86400000);
      return { status: daysUntil <= 3 ? 'due-soon' : 'upcoming', dueDate: due, periodKey: key, daysUntil };
    }

    if (!bill.paidMonths?.[key]) { lastUnpaidDue = due; lastUnpaidKey = key; }
    else { lastUnpaidDue = null; lastUnpaidKey = null; }

    due = new Date(due.getFullYear(), due.getMonth(), due.getDate() + cycleDays);
  }

  return { status: 'upcoming', dueDate: today, periodKey: dateKey(today), daysUntil: 0 };
}

export function getBillingPeriod(bill) {
  // Day-based cycles (every N days) — existing month-based bills omit cycleUnit
  if (bill.cycleUnit === 'days') return getDayBasedBillingPeriod(bill);

  const cycle  = bill.cycle || 1;
  const dueDay = bill.dueDay || 1;
  const now    = new Date();
  const today  = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const created = new Date(bill.createdAt || now);
  let y = created.getFullYear();
  let m = created.getMonth();
  if (!isFinite(y) || !isFinite(m)) { y = now.getFullYear(); m = now.getMonth(); }

  let lastUnpaidDue = null;
  let lastUnpaidKey = null;

  for (let i = 0; i < 500; i++) {
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const clampedDay  = Math.min(dueDay, daysInMonth);
    const due = new Date(y, m, clampedDay);
    const key = `${y}-${String(m + 1).padStart(2, '0')}`;

    if (due >= today) {
      if (lastUnpaidDue) return { status: 'overdue', dueDate: lastUnpaidDue, periodKey: lastUnpaidKey, daysUntil: 0 };
      if (bill.paidMonths?.[key]) return { status: 'paid', dueDate: due, periodKey: key, daysUntil: Math.round((due - today) / 86400000) };
      const daysUntil = Math.round((due - today) / 86400000);
      return { status: daysUntil <= 3 ? 'due-soon' : 'upcoming', dueDate: due, periodKey: key, daysUntil };
    }

    if (!bill.paidMonths?.[key]) { lastUnpaidDue = due; lastUnpaidKey = key; }
    else { lastUnpaidDue = null; lastUnpaidKey = null; }

    m += cycle;
    if (m >= 12) { y += Math.floor(m / 12); m = m % 12; }
  }

  const fallbackKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return { status: 'upcoming', dueDate: today, periodKey: fallbackKey, daysUntil: 0 };
}

function getBillStatus(bill) { return getBillingPeriod(bill).status; }

// ─── Brand logo ────────────────────────────────────────────────────────────────
// Real brand marks keep their brand colour. Generic bills (electricity, rent…)
// get a neutral icon, so the list is not a wall of tinted tiles.
function isVeryDark(hex) {
  const h = String(hex || '').replace('#', '');
  if (h.length !== 6) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.2;
}

function BrandLogo({ fa5Brand, brandLetter, letterColor, letterBg, icon, color, size = 20, bgSize = 40 }) {
  const { C } = useTheme();
  const wrap = { alignItems: 'center', borderRadius: bgSize / 2, height: bgSize, justifyContent: 'center', width: bgSize };
  if (fa5Brand) return (
    <View style={[wrap, { backgroundColor: C.cardInner }]}>
      <FontAwesome5 name={fa5Brand} size={size} color={isVeryDark(color) ? C.text1 : color} brand />
    </View>
  );
  if (brandLetter) return (
    <View style={[wrap, { backgroundColor: letterBg || color }]}>
      <Text style={{ color: letterColor || '#FFFFFF', fontSize: bgSize <= 40 ? 12 : 14, fontFamily: Font.semiBold }}>{brandLetter}</Text>
    </View>
  );
  return (
    <View style={[wrap, { backgroundColor: C.cardInner }]}>
      <Ionicons name={icon || 'receipt'} size={size} color={C.text2} />
    </View>
  );
}

// ─── Ordinal suffix ────────────────────────────────────────────────────────────
function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

const CYCLES = [
  { label: 'Monthly',        value: 1  },
  { label: 'Every 2 months', value: 2  },
  { label: 'Quarterly',      value: 3  },
  { label: 'Every 6 months', value: 6  },
  { label: 'Yearly',         value: 12 },
];
const CYCLE_LABELS = { 1: 'Monthly', 2: 'Every 2 months', 3: 'Quarterly', 6: 'Every 6 months', 12: 'Yearly' };

function cycleText(bill) {
  const cycle = bill.cycle || 1;
  if (bill.cycleUnit === 'days') return cycle === 1 ? 'Daily' : `Every ${cycle} days`;
  return CYCLE_LABELS[cycle] || `Every ${cycle} months`;
}

// ─── Summary card ──────────────────────────────────────────────────────────────
// A dark "ink" object in both themes (like the home balance card), so what sits
// on it uses the dark palette.
const INK = darkColors;

function SummaryCard({ summary, billCount }) {
  const { C } = useTheme();
  const progress = billCount ? summary.paidCount / billCount : 0;
  const monthName = new Date().toLocaleDateString('en-IN', { month: 'long' });
  const allPaid = billCount > 0 && summary.paidCount === billCount;

  let status = 'Nothing due in the next 3 days.';
  let statusColor = INK.onInk2;
  if (allPaid) { status = `All bills for ${monthName} are paid.`; statusColor = INK.income; }
  else if (summary.overdue > 0) {
    status = `${summary.overdue} overdue${summary.dueSoon > 0 ? `, ${summary.dueSoon} due in the next 3 days` : ''}.`;
    statusColor = INK.expense;
  } else if (summary.dueSoon > 0) {
    status = `${summary.dueSoon} due in the next 3 days.`;
    statusColor = INK.amber;
  }

  return (
    <View style={[{
      backgroundColor: C.balanceCard,
      borderColor: C.inkBorder,
      borderRadius: R.lg,
      borderWidth: StyleSheet.hairlineWidth,
      padding: S.lg,
    }, elevation(C, 2)]}>
      <Text style={[T.caption, { color: INK.onInk2 }]}>Total of all bills</Text>
      <Money value={summary.total} variant="display" color={INK.onInk} style={{ fontSize: 36, lineHeight: 42, marginTop: S.xxs }} />

      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: S.md }}>
        <Text style={[T.label, { color: INK.onInk }]}>{summary.paidCount} of {billCount} paid</Text>
        <Text style={[T.label, { color: INK.onInk2, fontVariant: ['tabular-nums'] }]}>{Math.round(progress * 100)}%</Text>
      </View>
      <View
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: billCount, now: summary.paidCount }}
        style={{ backgroundColor: INK.inkBorder, borderRadius: 2, height: 4, marginTop: S.xs, overflow: 'hidden' }}
      >
        <View style={{ backgroundColor: allPaid ? INK.income : INK.accentFill, height: 4, width: `${progress * 100}%` }} />
      </View>

      <View style={{ flexDirection: 'row', gap: S.md, marginTop: S.md }}>
        <View style={{ flex: 1 }}>
          <Text style={[T.caption, { color: INK.onInk2 }]}>Paid</Text>
          <Money value={summary.paid} variant="amount" color={INK.onInk} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[T.caption, { color: INK.onInk2 }]}>Left to pay</Text>
          <Money value={summary.unpaid} variant="amount" color={INK.onInk} />
        </View>
      </View>

      <View style={{ backgroundColor: INK.inkBorder, height: StyleSheet.hairlineWidth, marginVertical: S.md }} />
      <Text style={[T.caption, { color: statusColor }]}>{status}</Text>
    </View>
  );
}

// ─── Bill row ──────────────────────────────────────────────────────────────────
function BillRow({ bill, first, last, onPay, onUnpay, onEdit, onDelete }) {
  const { C } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { status, daysUntil, dueDate, periodKey } = getBillingPeriod(bill);
  const isPaid = status === 'paid';

  const dueDateStr = dueDate.toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short',
    ...(dueDate.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  });

  const paidAtStr = isPaid && bill.paidMonths?.[periodKey]?.paidAt
    ? new Date(bill.paidMonths[periodKey].paidAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
    : null;

  const dateText = isPaid
    ? (paidAtStr ? `Paid ${paidAtStr}` : 'Paid')
    : status === 'overdue'
      ? `Overdue since ${dueDateStr}`
      : daysUntil === 0
        ? 'Due today'
        : daysUntil === 1
          ? 'Due tomorrow'
          : `Due ${dueDateStr}, in ${daysUntil} days`;

  const dateColor = status === 'overdue' ? C.expense : status === 'due-soon' ? C.amber : isPaid ? C.income : C.text2;
  const togglePaid = () => (isPaid ? onUnpay(bill) : onPay(bill));

  return (
    <View style={[styles.groupSide, first && styles.groupTop, last && styles.groupBottom]}>
      {!first && <View style={styles.divider} />}
      <Pressable
        onPress={() => onEdit(bill)}
        onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); onEdit(bill); }}
        accessibilityRole="button"
        accessibilityLabel={`${bill.name}, ${currency.format(bill.amount)}, ${dateText}, ${cycleText(bill)}`}
        accessibilityHint="Opens the bill to edit it"
        accessibilityActions={[
          { name: 'togglePaid', label: isPaid ? 'Mark unpaid' : 'Mark paid' },
          { name: 'delete', label: 'Delete' },
        ]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'togglePaid') togglePaid();
          if (e.nativeEvent.actionName === 'delete') onDelete(bill);
        }}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: C.cardInner }]}
      >
        <BrandLogo
          fa5Brand={bill.fa5Brand}
          brandLetter={bill.brandLetter}
          letterColor={bill.letterColor}
          letterBg={bill.letterBg}
          icon={bill.icon}
          color={bill.color}
        />
        <View style={{ flex: 1 }}>
          <Text style={[T.bodyStrong, { color: C.text1 }]} numberOfLines={1}>{bill.name}</Text>
          <Text style={[T.caption, { color: dateColor, marginTop: 2 }]} numberOfLines={1}>{dateText}</Text>
          <Text style={[T.caption, { color: C.text2 }]} numberOfLines={1}>
            {cycleText(bill)}{bill.notes ? `. ${bill.notes}` : ''}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Money value={bill.amount} variant="amount" color={isPaid ? C.text2 : C.text1} />
          <TouchableOpacity
            onPress={togglePaid}
            accessibilityRole="button"
            accessibilityLabel={isPaid ? `Mark ${bill.name} unpaid` : `Mark ${bill.name} paid`}
            activeOpacity={0.6}
            hitSlop={{ left: 8, right: 8 }}
            style={{ justifyContent: 'center', minHeight: HIT, marginBottom: -S.xs }}
          >
            <Text style={[T.label, { color: isPaid ? C.text2 : C.accent, fontSize: 13 }]}>
              {isPaid ? 'Undo' : 'Mark paid'}
            </Text>
          </TouchableOpacity>
        </View>
      </Pressable>
    </View>
  );
}

const makeStyles = (C) => StyleSheet.create({
  groupSide: { backgroundColor: C.card, borderColor: C.border, borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  groupTop: { borderTopLeftRadius: R.md, borderTopRightRadius: R.md, borderTopWidth: StyleSheet.hairlineWidth },
  groupBottom: { borderBottomLeftRadius: R.md, borderBottomRightRadius: R.md, borderBottomWidth: StyleSheet.hairlineWidth },
  divider: { backgroundColor: C.divider, height: StyleSheet.hairlineWidth, marginLeft: S.md + 40 + S.sm },
  row: { alignItems: 'center', flexDirection: 'row', gap: S.sm, minHeight: 72, paddingHorizontal: S.md, paddingVertical: S.xs },
});

// ─── Add / Edit Bill sheet ─────────────────────────────────────────────────────
function AddBillModal({ visible, onClose, onAdd, onUpdate, onDelete, editingBill = null }) {
  const { C } = useTheme();
  useCurrency();
  const isEditing = !!editingBill;
  const [step,           setStep]           = useState('preset');
  const [selectedPreset, setSelectedPreset] = useState(null);
  const [name,           setName]           = useState('');
  const [amount,         setAmount]         = useState('');
  const [dueDay,         setDueDay]         = useState('1');
  const [cycle,          setCycle]          = useState(1);
  const [cycleUnit,      setCycleUnit]      = useState('months');
  const [cycleDays,      setCycleDays]      = useState('30');
  const [notes,          setNotes]          = useState('');
  const [catFilter,      setCatFilter]      = useState('All');

  const CATS = useMemo(() => ['All', ...new Set(BILL_PRESETS.map(p => p.category))], []);

  const filteredPresets = useMemo(() =>
    catFilter === 'All' ? BILL_PRESETS : BILL_PRESETS.filter(p => p.category === catFilter),
  [catFilter]);

  const reset = () => {
    setStep('preset');
    setSelectedPreset(null);
    setName('');
    setAmount('');
    setDueDay('1');
    setCycle(1);
    setCycleUnit('months');
    setCycleDays('30');
    setNotes('');
    setCatFilter('All');
  };

  const hydrateFromBill = (bill) => {
    const matched = BILL_PRESETS.find((p) => p.name === bill.name)
      || {
        name: 'Custom',
        icon: bill.icon || 'receipt',
        color: bill.color || '#94A3B8',
        category: bill.category || 'Bills',
        fa5Brand: bill.fa5Brand || null,
        brandLetter: bill.brandLetter || null,
        letterColor: bill.letterColor || null,
        letterBg: bill.letterBg || null,
      };
    setSelectedPreset(matched);
    setName(bill.name || '');
    setAmount(bill.amount != null ? String(bill.amount) : '');
    setNotes(bill.notes || '');
    setCatFilter('All');
    const unit = bill.cycleUnit === 'days' ? 'days' : 'months';
    setCycleUnit(unit);
    if (unit === 'days') {
      setCycleDays(String(bill.cycle || 30));
      setCycle(1);
      setDueDay('1');
    } else {
      setCycle(bill.cycle || 1);
      setDueDay(String(bill.dueDay || 1));
      setCycleDays('30');
    }
    setStep('details');
  };

  useEffect(() => {
    if (!visible) return;
    if (editingBill) hydrateFromBill(editingBill);
    else reset();
  }, [visible, editingBill]);

  const handleClose = () => { reset(); onClose(); };

  const selectPreset = (preset) => {
    Haptics.selectionAsync();
    setSelectedPreset(preset);
    if (preset.name !== 'Custom') setName(preset.name);
    setStep('details');
  };

  const handleSave = () => {
    const trimmedName = name.trim();
    if (!trimmedName) { Alert.alert('Name the bill', 'Enter a name, for example Electricity.'); return; }
    const amt = parseAmount(amount);
    if (!isFinite(amt) || amt <= 0) { Alert.alert('Check the amount', 'Enter an amount above zero.'); return; }

    let day = 1;
    let cycleValue = cycle;
    if (cycleUnit === 'days') {
      const days = parseInt(cycleDays, 10);
      if (!isFinite(days) || days < 1 || days > 3650) {
        Alert.alert('Check the cycle', 'Enter a number of days between 1 and 3650.');
        return;
      }
      cycleValue = days;
    } else {
      day = parseInt(dueDay, 10);
      if (!isFinite(day) || day < 1 || day > 31) { Alert.alert('Check the due day', 'Enter a day between 1 and 31.'); return; }
    }

    const visual = {
      icon:        selectedPreset?.icon        || editingBill?.icon        || 'receipt',
      color:       selectedPreset?.color       || editingBill?.color       || '#94A3B8',
      // When a preset is selected, take its brand fields as-is (including null)
      // so switching e.g. Spotify → Electricity does not keep the old brand logo.
      fa5Brand:    selectedPreset ? (selectedPreset.fa5Brand || null) : (editingBill?.fa5Brand || null),
      brandLetter: selectedPreset ? (selectedPreset.brandLetter || null) : (editingBill?.brandLetter || null),
      letterColor: selectedPreset ? (selectedPreset.letterColor || null) : (editingBill?.letterColor || null),
      letterBg:    selectedPreset ? (selectedPreset.letterBg || null) : (editingBill?.letterBg || null),
      category:    selectedPreset?.category    || editingBill?.category    || 'Bills',
    };

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    if (isEditing) {
      if (!onUpdate) return;
      onUpdate({
        ...editingBill,
        name: trimmedName,
        amount: amt,
        dueDay: day,
        cycle: cycleValue,
        cycleUnit,
        ...visual,
        notes: notes.trim(),
      });
    } else {
      onAdd({
        id: String(Date.now()),
        name: trimmedName,
        amount: amt,
        dueDay: day,
        cycle: cycleValue,
        cycleUnit,
        ...visual,
        notes: notes.trim(),
        isActive: true,
        paidMonths: {},
        createdAt: new Date().toISOString(),
      });
    }
    reset();
    onClose();
  };

  const preset = selectedPreset || BILL_PRESETS[0];
  const dayNum = parseInt(dueDay, 10) || 1;
  const daysNum = parseInt(cycleDays, 10) || 0;

  const title = step === 'preset'
    ? (isEditing ? 'Change bill type' : 'Choose a bill')
    : (isEditing ? 'Edit bill' : 'New bill');

  return (
    <Sheet visible={visible} onClose={handleClose} title={title}>
      {step === 'preset' ? (
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.xs, paddingBottom: S.md, paddingVertical: S.xxs }}>
            {CATS.map(cat => (
              <Chip key={cat} label={cat} selected={catFilter === cat} onPress={() => { Haptics.selectionAsync(); setCatFilter(cat); }} />
            ))}
          </ScrollView>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -S.xxs }}>
            {filteredPresets.map((p) => (
              <TouchableOpacity
                key={p.name}
                onPress={() => selectPreset(p)}
                accessibilityRole="button"
                accessibilityLabel={p.name}
                activeOpacity={0.6}
                style={{ alignItems: 'center', gap: S.xs, minHeight: 88, paddingHorizontal: S.xxs, paddingVertical: S.sm, width: '25%' }}
              >
                <BrandLogo fa5Brand={p.fa5Brand} brandLetter={p.brandLetter} letterColor={p.letterColor} letterBg={p.letterBg} icon={p.icon} color={p.color} size={20} bgSize={44} />
                <Text style={[T.label, { color: C.text1, textAlign: 'center' }]} numberOfLines={2}>{p.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {/* Selected type, tap to change */}
          <TouchableOpacity
            onPress={() => setStep('preset')}
            accessibilityRole="button"
            accessibilityLabel={`Bill type ${preset.name}. Change type`}
            activeOpacity={0.6}
            style={{ alignItems: 'center', backgroundColor: C.cardInner, borderRadius: R.md, flexDirection: 'row', gap: S.sm, marginBottom: S.lg, minHeight: 60, paddingHorizontal: S.sm }}
          >
            <BrandLogo fa5Brand={preset.fa5Brand} brandLetter={preset.brandLetter} letterColor={preset.letterColor} letterBg={preset.letterBg} icon={preset.icon} color={preset.color} size={18} bgSize={40} />
            <Text style={[T.bodyStrong, { color: C.text1, flex: 1 }]}>{preset.name}</Text>
            <Text style={[T.bodyStrong, { color: C.accent }]}>Change</Text>
          </TouchableOpacity>

          <FieldLabel>Amount</FieldLabel>
          <Input
            large
            prefix={getCurrencySymbol()}
            placeholder="0"
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={setAmount}
            autoFocus={!isEditing}
            accessibilityLabel="Amount"
          />

          <View style={{ marginTop: S.md }}>
            <FieldLabel>Name</FieldLabel>
            <Input
              placeholder={preset.name !== 'Custom' ? preset.name : 'For example, BESCOM electricity'}
              value={name}
              onChangeText={setName}
              accessibilityLabel="Bill name"
            />
          </View>

          <View style={{ marginTop: S.md }}>
            <FieldLabel>Repeats</FieldLabel>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.xs }}>
              {CYCLES.map(({ label, value }) => (
                <Chip
                  key={value}
                  label={label}
                  selected={cycleUnit === 'months' && cycle === value}
                  onPress={() => { Haptics.selectionAsync(); setCycle(value); setCycleUnit('months'); }}
                />
              ))}
              <Chip
                label="Every few days"
                selected={cycleUnit === 'days'}
                onPress={() => { Haptics.selectionAsync(); setCycleUnit('days'); }}
              />
            </View>
          </View>

          {cycleUnit === 'months' ? (
            <View style={{ marginTop: S.md }}>
              <FieldLabel>Due on day</FieldLabel>
              <View style={{ alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: S.xs }}>
                {['1', '5', '10', '15', '20', '25', '28'].map((d) => (
                  <Chip key={d} label={d} selected={dueDay === d} onPress={() => { Haptics.selectionAsync(); setDueDay(d); }} accessibilityLabel={`Day ${d}`} />
                ))}
                <Input
                  style={{ minHeight: 44, width: 72 }}
                  placeholder="Day"
                  keyboardType="number-pad"
                  value={dueDay}
                  onChangeText={setDueDay}
                  maxLength={2}
                  accessibilityLabel="Due day of the month"
                />
              </View>
              <Text style={[T.caption, { color: C.text2, marginTop: S.xs }]}>
                Reminders come the day before and on the {ordinal(dayNum)}.
              </Text>
            </View>
          ) : (
            <View style={{ marginTop: S.md }}>
              <FieldLabel>Every how many days</FieldLabel>
              <View style={{ alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: S.xs }}>
                {['7', '15', '30', '45', '60'].map((d) => (
                  <Chip key={d} label={`${d} days`} selected={cycleDays === d} onPress={() => { Haptics.selectionAsync(); setCycleDays(d); }} />
                ))}
                <Input
                  style={{ minHeight: 44, width: 80 }}
                  placeholder="Days"
                  keyboardType="number-pad"
                  value={cycleDays}
                  onChangeText={setCycleDays}
                  maxLength={4}
                  accessibilityLabel="Number of days"
                />
              </View>
              <Text style={[T.caption, { color: C.text2, marginTop: S.xs }]}>
                Repeats every {daysNum || '—'} day{daysNum === 1 ? '' : 's'}{isEditing ? '' : ', starting today'}.
              </Text>
            </View>
          )}

          <View style={{ marginTop: S.md }}>
            <FieldLabel>Note (optional)</FieldLabel>
            <Input
              placeholder="Account number, provider"
              value={notes}
              onChangeText={setNotes}
              accessibilityLabel="Note"
            />
          </View>

          <Button label={isEditing ? 'Save changes' : 'Add bill'} onPress={handleSave} style={{ marginTop: S.xl }} />
          {isEditing && onDelete && (
            <Button label="Delete bill" variant="destructive" onPress={() => onDelete(editingBill)} style={{ marginTop: S.sm }} />
          )}
        </ScrollView>
      )}
    </Sheet>
  );
}

// ─── Bills Screen ──────────────────────────────────────────────────────────────
export default function BillsScreen({ bills, onAddBill, onUpdateBill, onDeleteBill, onMarkPaid, onMarkUnpaid }) {
  const { C }          = useTheme();
  useCurrency();
  const [showModal, setShowModal] = useState(false);
  const [editingBill, setEditingBill] = useState(null);
  const [filter,    setFilter]    = useState('all');

  const enriched = useMemo(() => bills.map(b => ({ ...b, _status: getBillStatus(b) })), [bills]);

  const filtered = useMemo(() => {
    if (filter === 'paid')   return enriched.filter(b => b._status === 'paid');
    if (filter === 'unpaid') return enriched.filter(b => b._status !== 'paid');
    return enriched;
  }, [enriched, filter]);

  const sorted = useMemo(() => {
    const order = { overdue: 0, 'due-soon': 1, upcoming: 2, paid: 3 };
    return [...filtered].sort((a, b) => {
      const od = order[a._status] - order[b._status];
      return od !== 0 ? od : (a.dueDay || 0) - (b.dueDay || 0);
    });
  }, [filtered]);

  const summary = useMemo(() => {
    const total     = bills.reduce((s, b) => s + b.amount, 0);
    const paidBills = bills.filter(b => getBillingPeriod(b).status === 'paid');
    const paid      = paidBills.reduce((s, b) => s + b.amount, 0);
    const unpaid    = total - paid;
    const overdue   = bills.filter(b => getBillingPeriod(b).status === 'overdue').length;
    const dueSoon   = bills.filter(b => getBillingPeriod(b).status === 'due-soon').length;
    return { total, paid, unpaid, overdue, dueSoon, paidCount: paidBills.length };
  }, [bills]);

  const openAdd = useCallback(() => {
    setEditingBill(null);
    setShowModal(true);
  }, []);

  const openEdit = useCallback((bill) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditingBill(bill);
    setShowModal(true);
  }, []);

  const closeModal = useCallback(() => {
    setShowModal(false);
    setEditingBill(null);
  }, []);

  const handleDelete = useCallback((bill) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert('Delete bill?', `${bill.name} will be removed. Entries already in Activity stay.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => onDeleteBill(bill.id) },
    ]);
  }, [onDeleteBill]);

  // From the edit sheet: close it first so the confirmation is not hidden behind it.
  const deleteFromSheet = useCallback((bill) => {
    closeModal();
    setTimeout(() => handleDelete(bill), 320);
  }, [closeModal, handleDelete]);

  const handlePay = useCallback((bill) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Alert.alert(
      `Mark ${bill.name} as paid?`,
      `${currency.format(bill.amount)} will be added to Activity as an expense.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Mark paid', onPress: () => onMarkPaid(bill) },
      ]
    );
  }, [onMarkPaid]);

  const handleUnpay = useCallback((bill) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Alert.alert(
      `Mark ${bill.name} as unpaid?`,
      'The expense that was added for it is removed from Activity.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Mark unpaid', style: 'destructive', onPress: () => onMarkUnpaid(bill) },
      ]
    );
  }, [onMarkUnpaid]);

  // A plain element (not a component defined in render), so the header does
  // not remount on every change.
  const listHeader = (
    <View>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: S.md, minHeight: 56 }}>
        <Text accessibilityRole="header" style={[T.title, { color: C.text1 }]}>Bills</Text>
        <TouchableOpacity
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); openAdd(); }}
          accessibilityRole="button"
          accessibilityLabel="Add bill"
          hitSlop={hitSlop}
          style={{ alignItems: 'center', flexDirection: 'row', gap: S.xxs, minHeight: HIT, paddingHorizontal: S.xxs }}
        >
          <Ionicons name="add" size={20} color={C.accent} />
          <Text style={[T.bodyStrong, { color: C.accent }]}>Add bill</Text>
        </TouchableOpacity>
      </View>

      {bills.length > 0 && (
        <>
          <SummaryCard summary={summary} billCount={bills.length} />
          <View style={{ marginBottom: S.md, marginTop: S.xl }}>
            <Segmented
              value={filter}
              onChange={(v) => { Haptics.selectionAsync(); setFilter(v); }}
              options={[
                { value: 'all', label: 'All' },
                { value: 'unpaid', label: 'Unpaid' },
                { value: 'paid', label: 'Paid' },
              ]}
            />
          </View>
        </>
      )}
    </View>
  );

  const listEmpty = bills.length === 0 ? (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: S.sm, justifyContent: 'space-between', paddingVertical: S.xs }}>
      <Text style={[T.body, { color: C.text2, flex: 1 }]}>No bills yet.</Text>
      <TouchableOpacity onPress={openAdd} accessibilityRole="button" hitSlop={hitSlop} style={{ justifyContent: 'center', minHeight: HIT }}>
        <Text style={[T.bodyStrong, { color: C.accent }]}>Add a bill</Text>
      </TouchableOpacity>
    </View>
  ) : (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: S.sm, justifyContent: 'space-between', paddingVertical: S.xs }}>
      <Text style={[T.body, { color: C.text2, flex: 1 }]}>{filter === 'paid' ? 'No bills paid yet this cycle.' : 'Everything is paid.'}</Text>
      <TouchableOpacity onPress={() => setFilter('all')} accessibilityRole="button" hitSlop={hitSlop} style={{ justifyContent: 'center', minHeight: HIT }}>
        <Text style={[T.bodyStrong, { color: C.accent }]}>Show all</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <MeshBackground blobs="bills" isDark={C.isDark} />
      <FlatList
        data={sorted}
        keyExtractor={b => b.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 120, paddingHorizontal: S.gutter, paddingTop: S.xs }}
        ListHeaderComponent={listHeader}
        renderItem={({ item, index }) => (
          <BillRow
            bill={item}
            first={index === 0}
            last={index === sorted.length - 1}
            onPay={handlePay}
            onUnpay={handleUnpay}
            onEdit={openEdit}
            onDelete={handleDelete}
          />
        )}
        ListEmptyComponent={listEmpty}
      />

      <AddBillModal
        visible={showModal}
        onClose={closeModal}
        onAdd={onAddBill}
        onUpdate={onUpdateBill}
        onDelete={deleteFromSheet}
        editingBill={editingBill}
      />
    </SafeAreaView>
  );
}
