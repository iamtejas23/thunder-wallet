import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  AppState,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import MeshBackground from './MeshBackground';
import Reanimated, { FadeInDown, FadeOut, useReducedMotion } from 'react-native-reanimated';
import Money from './Money';
import PressableScale from './PressableScale';
import { Button, FieldLabel, Input, Segmented, Sheet } from './Sheet';
import { T } from './Typography';
import { HIT, MOTION, R, S, elevation, hitSlop } from './Tokens';
import { alpha, darkColors, useTheme } from './ThemeContext';
import { loadWalletData, WALLET_KEY_LABELS } from './WalletStorage';
import { formatMoney, getCurrencySymbol, hasFraction, money, moneyCompact, parseAmount, useCurrency } from './CurrencyContext';
import SettingsScreen from './SettingsScreen';
import TransactionList from './TransactionList';
import TransactionModal from './TransactionModal';
import SmartCaptureModal from './SmartCaptureModal';
import { clearIncomingShare, readIncomingShare } from './capture/shareInbox';
import { MERCHANT_MEMORY_KEY } from './capture/categorySuggest';
import BillsScreen, { BILLS_KEY, getBillingPeriod } from './BillsScreen';
import CardScreen, { clearAllCardData } from './CardScreen';
import { clearStoredPin } from './PinScreen';
import { scheduleDailyReview, scheduleBillReminders, requestNotificationPermission } from './NotificationService';
import { useUpdateChecker } from './UpdateChecker';
import UpdateModal from './UpdateModal';
import BackupReminderModal from './BackupReminderModal';
import { shouldShowBackupReminder } from './BackupService';
import { deleteAllExports } from './ExportFiles';
import { applyGoalEdit, formatDeadline, readGoalForm } from './Goals';
import { readableOn } from './Contrast';

const Tab = createBottomTabNavigator();
const STORAGE_KEY = 'transactions';
const BUDGET_KEY = 'monthlyBudget';
const GOALS_KEY = 'savingsGoals';
const CAT_BUDGETS_KEY = 'categoryBudgets';
const SAVINGS_KEY = 'savings_v1';
const HIDE_BALANCE_KEY = 'hideBalanceFeature';
const DAILY_LIMIT_KEY = 'dailySpendLimit';
const DEFAULT_MONTHLY_BUDGET = 30000;

const GOAL_PRESETS = [
  { icon: 'phone-portrait', color: '#60A5FA', label: 'Phone' },
  { icon: 'airplane', color: '#4ECDC4', label: 'Trip' },
  { icon: 'car', color: '#F87171', label: 'Vehicle' },
  { icon: 'home', color: '#A78BFA', label: 'Home' },
  { icon: 'laptop', color: '#FCD34D', label: 'Laptop' },
  { icon: 'star', color: '#FB923C', label: 'Dream' },
  { icon: 'school', color: '#34D399', label: 'Study' },
  { icon: 'heart', color: '#F87171', label: 'Health' },
  { icon: 'diamond', color: '#60A5FA', label: 'Luxury' },
  { icon: 'gift', color: '#FCD34D', label: 'Gift' },
];

// Formatters follow the user's currency preference (display only — never converts amounts).
const currency = money;
const compactCurrency = moneyCompact;

const normalizeTransaction = (t) => {
  const hasType = t.type === 'income' || t.type === 'expense';
  const type = hasType ? t.type : 'expense';
  const raw = Number.parseFloat(t.amount) || 0;
  const amount = type === 'expense' ? -Math.abs(raw) : Math.abs(raw);
  return {
    ...t,
    id: String(t.id || Date.now()),
    amount,
    type,
    date: t.date || new Date().toISOString(),
    note: t.note || '',
    recurring: t.recurring || null,
  };
};

// Returns "YYYY-MM-DD" in LOCAL timezone — avoids UTC-offset date-shift bugs
const localDateStr = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const toLocalDate = (value) => {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Top categories for charts; folds the rest into "Other" so the donut always closes. */
const buildCategoryPie = (transactions, { monthOnly = false, C = darkColors } = {}) => {
  const now = new Date();
  const cm = now.getMonth();
  const cy = now.getFullYear();
  const cats = {};
  let total = 0;

  transactions.forEach((t) => {
    if (!(t.amount < 0)) return;
    const d = toLocalDate(t.date);
    if (!d) return;
    if (monthOnly && (d.getMonth() !== cm || d.getFullYear() !== cy)) return;
    const abs = Math.abs(t.amount);
    const cat = t.category || 'Other';
    cats[cat] = (cats[cat] || 0) + abs;
    total += abs;
  });

  const entries = Object.entries(cats).sort(([, a], [, b]) => b - a);
  let rows = entries;
  if (entries.length > 6) {
    const top = entries.slice(0, 5);
    const otherAmount = entries.slice(5).reduce((s, [, amount]) => s + amount, 0);
    rows = [...top, ['Other', otherAmount]];
  }

  const pieData = rows.map(([category, amount], i) => ({
    category,
    amount,
    percentage: total ? (amount / total) * 100 : 0,
    color: category === 'Other' ? C.chartOther : C.chart[i % C.chart.length],
  }));

  return { pieData, pieTotal: total };
};

const polarToCartesian = (c, r, deg) => {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: c + r * Math.cos(rad), y: c + r * Math.sin(rad) };
};

const describeArc = (c, r, s, e) => {
  const start = polarToCartesian(c, r, e);
  const end = polarToCartesian(c, r, s);
  const flag = e - s <= 180 ? '0' : '1';
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${flag} 0 ${end.x} ${end.y}`;
};

/** Filled donut wedge — much better tap target than a stroked arc. */
const describeDonutSlice = (cx, cy, rOuter, rInner, startAngle, endAngle) => {
  const sweep = endAngle - startAngle;
  if (sweep <= 0) return null;
  const large = sweep <= 180 ? '0' : '1';
  const so = polarToCartesian(cx, rOuter, endAngle);
  const eo = polarToCartesian(cx, rOuter, startAngle);
  const si = polarToCartesian(cx, rInner, endAngle);
  const ei = polarToCartesian(cx, rInner, startAngle);
  return [
    `M ${so.x} ${so.y}`,
    `A ${rOuter} ${rOuter} 0 ${large} 0 ${eo.x} ${eo.y}`,
    `L ${ei.x} ${ei.y}`,
    `A ${rInner} ${rInner} 0 ${large} 1 ${si.x} ${si.y}`,
    'Z',
  ].join(' ');
};

/** Convert touch point to degrees where 0 = top, clockwise (matches donut). */
const touchToDonutAngle = (x, y, cx, cy) => {
  let deg = (Math.atan2(y - cy, x - cx) * 180) / Math.PI + 90;
  if (deg < 0) deg += 360;
  if (deg >= 360) deg -= 360;
  return deg;
};

// ─── Streak ───────────────────────────────────────────────────────────────────
function calculateStreak(transactions, monthlyBudget) {
  const now = new Date();
  let streak = 0;
  for (let i = 0; i < 60; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const dailyBudget = monthlyBudget / dim;
    const dateStr = localDateStr(d);
    const daySpend = transactions
      .filter((t) => localDateStr(new Date(t.date)) === dateStr && t.amount < 0)
      .reduce((s, t) => s + Math.abs(t.amount), 0);
    if (daySpend <= dailyBudget) streak++;
    else break;
  }
  return streak;
}

// ─── Smart Insights ───────────────────────────────────────────────────────────
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function generateSmartInsights(transactions) {
  if (!transactions.length) return [];
  const expenses = transactions.filter((t) => t.amount < 0 && toLocalDate(t.date));
  if (!expenses.length) return [];
  const insights = [];

  const dowSpend = {};
  expenses.forEach((t) => { const dow = toLocalDate(t.date).getDay(); dowSpend[dow] = (dowSpend[dow] || 0) + Math.abs(t.amount); });
  const [peakDow] = Object.entries(dowSpend).sort(([, a], [, b]) => b - a);
  if (peakDow) insights.push({ icon: 'calendar-outline', color: 'blue', title: 'Peak spending day', body: `You spend the most on ${DAY_NAMES[+peakDow[0]]}s.` });

  const wEnd = expenses.filter((t) => [0, 6].includes(toLocalDate(t.date).getDay())).reduce((s, t) => s + Math.abs(t.amount), 0);
  const wDay = expenses.filter((t) => ![0, 6].includes(toLocalDate(t.date).getDay())).reduce((s, t) => s + Math.abs(t.amount), 0);
  if (wEnd > wDay * 0.6) insights.push({ icon: 'sunny-outline', color: 'amber', title: 'Weekend spending', body: 'Weekends take a large share of your spending. A weekend limit could help.' });
  else if (expenses.length > 5) insights.push({ icon: 'briefcase-outline', color: 'purple', title: 'Steady weekends', body: 'Weekend spending stays in line with the rest of the week.' });

  if (expenses.length >= 3) {
    const avg = expenses.reduce((s, t) => s + Math.abs(t.amount), 0) / expenses.length;
    insights.push({ icon: 'receipt-outline', color: 'income', title: 'Average expense', body: `${currency.format(avg)} per entry.` });
  }

  const incomeRatio = transactions.filter((t) => t.amount >= 0).length / transactions.length;
  if (incomeRatio < 0.15 && transactions.length >= 8) insights.push({ icon: 'alert-circle-outline', color: 'amber', title: 'Add income entries', body: 'Most entries are expenses. Record income to keep your balance accurate.' });

  return insights.slice(0, 4);
}

// ─── Shared building blocks ───────────────────────────────────────────────────
// Grouped list: one surface, rows separated by inset hairlines. Cards are kept
// for real objects (the balance card); list-like content uses this.
function Group({ children, style }) {
  const { C } = useTheme();
  return (
    <View style={[{ backgroundColor: C.card, borderColor: C.border, borderRadius: R.md, borderWidth: StyleSheet.hairlineWidth }, elevation(C), style]}>
      {children}
    </View>
  );
}

function Divider({ inset = S.md }) {
  const { C } = useTheme();
  return <View style={{ backgroundColor: C.divider, height: StyleSheet.hairlineWidth, marginLeft: inset }} />;
}

// Section title with optional text actions on the right.
function SectionHeader({ title, actions = [] }) {
  const { C } = useTheme();
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: S.xs, marginTop: S.xxl, minHeight: HIT }}>
      <Text accessibilityRole="header" style={[T.headline, { color: C.text1 }]}>{title}</Text>
      <View style={{ flexDirection: 'row', gap: S.xs }}>
        {actions.map((a) => (
          <TextAction key={a.label} label={a.label} onPress={a.onPress} />
        ))}
      </View>
    </View>
  );
}

function TextAction({ label, onPress, color, accessibilityLabel }) {
  const { C } = useTheme();
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      onPress={onPress}
      activeOpacity={0.6}
      hitSlop={hitSlop}
      style={{ justifyContent: 'center', minHeight: HIT, paddingHorizontal: S.xxs }}
    >
      <Text style={[T.bodyStrong, { color: color || C.accent }]}>{label}</Text>
    </TouchableOpacity>
  );
}

// Thin progress bar: 4pt, rounded ends, no glow.
function Bar({ percent, color }) {
  const { C } = useTheme();
  return (
    <View style={{ backgroundColor: C.cardInner, borderRadius: 2, height: 4, overflow: 'hidden' }}>
      <View style={{ backgroundColor: color, borderRadius: 2, height: 4, width: `${Math.max(0, Math.min(percent, 100))}%` }} />
    </View>
  );
}

// ─── Goal reached (calm confirmation, replaces the confetti modal) ─────────────
function GoalReachedToast({ goal, onDismiss }) {
  const { C } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!goal) return undefined;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const t = setTimeout(onDismiss, 6000);
    return () => clearTimeout(t);
  }, [goal, onDismiss]);

  if (!goal) return null;
  return (
    <Reanimated.View
      entering={reduceMotion ? undefined : FadeInDown.duration(MOTION.sheetIn)}
      exiting={reduceMotion ? undefined : FadeOut.duration(MOTION.sheetOut)}
      accessibilityLiveRegion="polite"
      style={{ bottom: TAB_BAR_HEIGHT + insets.bottom + S.sm, left: S.gutter, position: 'absolute', right: S.gutter }}
    >
      <Pressable
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityHint="Dismisses this message"
        style={[{ alignItems: 'center', backgroundColor: C.sheet, borderColor: C.border, borderRadius: R.md, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: S.sm, minHeight: 56, paddingHorizontal: S.md, paddingVertical: S.sm }, elevation(C, 2)]}
      >
        <Ionicons name="checkmark-circle" size={20} color={C.income} />
        <Text style={[T.body, { color: C.text1, flex: 1 }]}>
          Goal reached. {currency.format(goal.target)} saved for {goal.name}.
        </Text>
      </Pressable>
    </Reanimated.View>
  );
}

// ─── AppHeader ────────────────────────────────────────────────────────────────
function AppHeader({ onSettingsPress }) {
  const { C } = useTheme();

  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: S.md, minHeight: HIT }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: S.sm }}>
        <Image source={require('./assets/logo.png')} style={{ borderRadius: R.sm, height: 28, width: 28 }} accessibilityIgnoresInvertColors />
        <Text style={[T.headline, { color: C.text1 }]}>Thunder Wallet</Text>
      </View>
      <TouchableOpacity
        onPress={onSettingsPress}
        accessibilityRole="button"
        accessibilityLabel="Settings"
        style={{ alignItems: 'center', height: HIT, justifyContent: 'center', marginRight: -S.xs, width: HIT }}
        activeOpacity={0.6}
      >
        <Ionicons name="settings-outline" size={22} color={C.text2} />
      </TouchableOpacity>
    </View>
  );
}

// ─── Goal row ─────────────────────────────────────────────────────────────────
function GoalRow({ goal, onDelete, onEdit }) {
  const { C } = useTheme();
  const progress = Math.min((goal.savedAmount / goal.target) * 100, 100);
  const isComplete = progress >= 100;
  const daysLeft = goal.deadline
    ? Math.max(Math.ceil((new Date(goal.deadline) - new Date()) / 86400000), 0)
    : null;

  return (
    <View style={{ flexDirection: 'row', gap: S.sm, paddingLeft: S.md, paddingVertical: S.sm }}>
      <TouchableOpacity
        onPress={() => onEdit(goal)}
        accessibilityRole="button"
        accessibilityLabel={`${goal.name}, ${compactCurrency.format(goal.savedAmount)} of ${compactCurrency.format(goal.target)}`}
        accessibilityHint="Edit this goal"
        activeOpacity={0.6}
        style={{ flex: 1, flexDirection: 'row', gap: S.sm }}
      >
      <Ionicons name={goal.icon || 'flag-outline'} size={20} color={C.text2} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: S.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: S.xs }}>
          <Text style={[T.bodyStrong, { color: C.text1, flexShrink: 1 }]} numberOfLines={1}>{goal.name}</Text>
          <Text style={[T.caption, { color: isComplete ? C.income : daysLeft !== null && daysLeft < 7 ? C.expense : C.text3 }]}>
            {isComplete ? 'Reached' : daysLeft === null ? '' : daysLeft === 0 ? 'Due today' : `${daysLeft} days left`}
          </Text>
        </View>
        <Bar percent={progress} color={isComplete ? C.income : C.accentFill} />
        <Text style={[T.caption, { color: C.text2, fontVariant: ['tabular-nums'] }]}>
          {compactCurrency.format(Math.min(goal.savedAmount, goal.target))} of {compactCurrency.format(goal.target)} · {Math.round(progress)}%
        </Text>
      </View>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => onDelete(goal.id)}
        accessibilityRole="button"
        accessibilityLabel={`Remove goal ${goal.name}`}
        style={{ alignItems: 'center', height: HIT, justifyContent: 'center', width: HIT }}
      >
        <Ionicons name="close" size={18} color={C.text3} />
      </TouchableOpacity>
    </View>
  );
}

// ─── Goal Modal (add, or edit when `goal` is given) ───────────────────────────
function GoalModal({ visible, goal, onClose, onAdd, onUpdate }) {
  const { C } = useTheme();
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [deadline, setDeadline] = useState('');
  const [savedAmount, setSavedAmount] = useState('');
  const [selectedPreset, setSelectedPreset] = useState(0);

  const reset = () => { setName(''); setTarget(''); setDeadline(''); setSavedAmount(''); setSelectedPreset(0); };

  useEffect(() => {
    if (!visible || !goal) return;
    setName(goal.name || '');
    setTarget(String(goal.target ?? ''));
    setSavedAmount(goal.savedAmount ? String(goal.savedAmount) : '');
    setDeadline(formatDeadline(goal.deadline));
    setSelectedPreset(GOAL_PRESETS.findIndex((p) => p.icon === goal.icon));
  }, [visible, goal]);

  const handleSave = () => {
    const { error, fields } = readGoalForm({ name, target, saved: savedAmount, deadline });
    if (error) { Alert.alert(...error); return; }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    // An older goal may have an icon that is not in the list; keep it unless a new one is picked.
    const preset = GOAL_PRESETS[selectedPreset];
    const look = preset ? { icon: preset.icon, color: preset.color } : {};
    if (goal) onUpdate(applyGoalEdit(goal, { ...fields, ...look }));
    else onAdd({ id: `${Date.now()}`, ...fields, ...look, createdAt: new Date().toISOString() });
    reset();
    onClose();
  };

  const close = () => { reset(); onClose(); };
  return (
    <Sheet visible={visible} onClose={close} title={goal ? 'Edit goal' : 'New goal'}>
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <FieldLabel>Icon</FieldLabel>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.xs, paddingBottom: S.md }}>
          {GOAL_PRESETS.map((p, i) => {
            const active = selectedPreset === i;
            return (
              <TouchableOpacity
                key={p.label}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                accessibilityLabel={p.label}
                onPress={() => { Haptics.selectionAsync(); setSelectedPreset(i); }}
                style={{ alignItems: 'center', gap: S.xxs, width: 56 }}
              >
                <View style={{ alignItems: 'center', backgroundColor: active ? C.accentBg : C.cardInner, borderColor: active ? C.accentBorder : C.border, borderRadius: R.md, borderWidth: StyleSheet.hairlineWidth, height: 48, justifyContent: 'center', width: 48 }}>
                  <Ionicons name={p.icon} size={22} color={active ? C.accent : C.text2} />
                </View>
                <Text style={[T.label, { color: active ? C.text1 : C.text3 }]}>{p.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <FieldLabel>Name</FieldLabel>
        <Input placeholder="New phone, a trip" value={name} onChangeText={setName} accessibilityLabel="Goal name" />

        <View style={{ flexDirection: 'row', gap: S.sm, marginTop: S.md }}>
          <View style={{ flex: 1 }}>
            <FieldLabel>Target</FieldLabel>
            <Input prefix={getCurrencySymbol()} placeholder="0" keyboardType="decimal-pad" value={target} onChangeText={setTarget} accessibilityLabel="Target amount" />
          </View>
          <View style={{ flex: 1 }}>
            <FieldLabel>Already saved</FieldLabel>
            <Input prefix={getCurrencySymbol()} placeholder="0" keyboardType="decimal-pad" value={savedAmount} onChangeText={setSavedAmount} accessibilityLabel="Amount already saved" />
          </View>
        </View>

        <View style={{ marginTop: S.md }}>
          <FieldLabel>Deadline (optional)</FieldLabel>
          <Input placeholder="DD/MM/YYYY" value={deadline} onChangeText={setDeadline} accessibilityLabel="Deadline, day month year" />
        </View>

        <Button label={goal ? 'Save changes' : 'Create goal'} onPress={handleSave} style={{ marginTop: S.xl }} />
      </ScrollView>
    </Sheet>
  );
}

// ─── Add Savings Modal ────────────────────────────────────────────────────────
function AddSavingsModal({ visible, type, onClose, onSave }) {
  const { C } = useTheme();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  const isDeposit = type === 'deposit';

  const reset = () => { setAmount(''); setNote(''); };

  const handleSave = () => {
    const amt = parseAmount(amount);
    if (!Number.isFinite(amt) || amt <= 0) { Alert.alert('Invalid amount', 'Enter a valid amount greater than zero.'); return; }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onSave({ id: `${Date.now()}`, type, amount: amt, note: note.trim(), date: new Date().toISOString() });
    reset();
    onClose();
  };

  const close = () => { reset(); onClose(); };
  return (
    <Sheet visible={visible} onClose={close} title={isDeposit ? 'Deposit to savings' : 'Withdraw from savings'}>
      <FieldLabel>Amount</FieldLabel>
      <Input large prefix={getCurrencySymbol()} placeholder="0" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} autoFocus accessibilityLabel="Amount" />

      <View style={{ marginTop: S.md }}>
        <FieldLabel>Note (optional)</FieldLabel>
        <Input
          placeholder={isDeposit ? 'Monthly savings, bonus' : 'Emergency, purchase'}
          value={note}
          onChangeText={setNote}
          accessibilityLabel="Note"
        />
      </View>

      <Button label={isDeposit ? 'Deposit' : 'Withdraw'} onPress={handleSave} style={{ marginTop: S.xl }} />
    </Sheet>
  );
}

// ─── Category Budget Modal ────────────────────────────────────────────────────
const BUDGET_CATEGORIES = ['Food', 'Travel', 'Shopping', 'Bills', 'Rent', 'Health', 'Entertainment', 'Groceries', 'Education', 'Fuel', 'Savings', 'Other'];

function CategoryBudgetModal({ visible, onClose, categoryBudgets, onSave, C }) {
  const [budgets, setBudgets] = useState({ ...categoryBudgets });

  // Re-sync local state whenever the modal opens (useState initializer only runs once)
  useEffect(() => {
    if (visible) setBudgets({ ...categoryBudgets });
  }, [visible]);

  const handleSave = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onSave(budgets);
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Category limits" subtitle="Monthly limits per category. Leave blank for no limit." maxHeight="88%">
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {BUDGET_CATEGORIES.map((cat) => (
          <View key={cat} style={{ alignItems: 'center', flexDirection: 'row', gap: S.sm, marginBottom: S.xs }}>
            <Text style={[T.body, { color: C.text1, width: 108 }]}>{cat}</Text>
            <Input
              style={{ flex: 1 }}
              prefix={getCurrencySymbol()}
              placeholder="No limit"
              keyboardType="decimal-pad"
              value={budgets[cat] ? String(budgets[cat]) : ''}
              onChangeText={(v) => setBudgets((b) => ({ ...b, [cat]: parseAmount(v) || 0 }))}
              accessibilityLabel={`${cat} monthly limit`}
            />
          </View>
        ))}
      </ScrollView>
      <Button label="Save limits" onPress={handleSave} style={{ marginTop: S.md }} />
    </Sheet>
  );
}

// ─── Interactive Donut Chart ──────────────────────────────────────────────────
function InteractiveDonutChart({ data, total, selectedSegment, onSelectSegment, C }) {
  const SIZE = 240;
  const CX = 120;
  const R_OUTER = 104;
  const R_INNER = 74;
  const EXPLODE = 6;
  const GAP = 2.5;

  const slices = useMemo(() => {
    if (!data.length || total <= 0) return [];
    const ringTotal = data.reduce((s, item) => s + item.amount, 0) || total;
    let startAngle = 0;
    return data.map((item, i) => {
      const segAngle = (item.amount / ringTotal) * 360;
      const gap = data.length > 1 && segAngle > GAP * 2 ? GAP : 0;
      const arcStart = startAngle + gap / 2;
      const arcEnd = startAngle + segAngle - gap / 2;
      const mid = startAngle + segAngle / 2;
      const midRad = ((mid - 90) * Math.PI) / 180;
      const slice = {
        ...item,
        index: i,
        arcStart,
        arcEnd: Math.min(arcEnd, 359.99),
        mid,
        midRad,
        segAngle,
      };
      startAngle += segAngle;
      return slice;
    }).filter((s) => s.segAngle > 0 && s.arcEnd > s.arcStart);
  }, [data, total]);

  const handleTap = (locationX, locationY) => {
    if (!slices.length) return;
    const dx = locationX - CX;
    const dy = locationY - CX;
    const dist = Math.sqrt(dx * dx + dy * dy);
    // Only register taps on the ring (not the hollow center / outside)
    if (dist < R_INNER - 4 || dist > R_OUTER + 8) return;

    const angle = touchToDonutAngle(locationX, locationY, CX, CX);
    const hit = slices.find((s) => angle >= s.arcStart && angle <= s.arcEnd)
      || slices.find((s) => angle >= s.arcStart - GAP / 2 && angle <= s.arcEnd + GAP / 2);
    if (!hit) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onSelectSegment(selectedSegment === hit.index ? null : hit.index);
  };

  if (!slices.length) {
    return (
      <View style={{ width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={SIZE} height={SIZE}>
          <Circle cx={CX} cy={CX} r={(R_OUTER + R_INNER) / 2} stroke={C.cardInner} strokeWidth={R_OUTER - R_INNER} fill="none" />
        </Svg>
      </View>
    );
  }

  return (
    <Pressable
      style={{ width: SIZE, height: SIZE }}
      onPress={(e) => {
        const { locationX, locationY } = e.nativeEvent;
        handleTap(locationX, locationY);
      }}
    >
      <Svg width={SIZE} height={SIZE} pointerEvents="none">
        <Circle cx={CX} cy={CX} r={(R_OUTER + R_INNER) / 2} stroke={C.cardInner} strokeWidth={R_OUTER - R_INNER} fill="none" />
        {slices.map((slice) => {
          const isSel = selectedSegment === slice.index;
          const dx = isSel ? Math.cos(slice.midRad) * EXPLODE : 0;
          const dy = isSel ? Math.sin(slice.midRad) * EXPLODE : 0;
          const path = describeDonutSlice(CX, CX, R_OUTER, R_INNER, slice.arcStart, slice.arcEnd);
          if (!path) return null;
          return (
            <G key={`${slice.category}-${slice.index}`} transform={`translate(${dx}, ${dy})`}>
              <Path
                d={path}
                fill={slice.color}
                fillOpacity={selectedSegment !== null && !isSel ? 0.28 : 1}
                stroke={C.card}
                strokeWidth={1.5}
              />
            </G>
          );
        })}
      </Svg>
    </Pressable>
  );
}

// ─── Month spending heatmap (calendar map) ────────────────────────────────────
// One hue (the accent) in steps of intensity. Rendered inside a Group; the
// section header above it carries the title and the month total.
function SpendingHeatmap({ transactions, C, dayTotals: given }) {
  const [picked, setPicked] = useState(null);
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDow = new Date(year, month, 1).getDay();

  const dayTotals = useMemo(() => given || monthDayTotals(transactions), [given, transactions]);

  const maxSpend = Math.max(...Object.values(dayTotals), 1);
  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push({ empty: true, key: `e${i}` });
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ empty: false, day, amount: dayTotals[day] || 0, key: `d${day}` });
  }

  const level = (amount) => (amount ? Math.min(amount / maxSpend, 1) : 0);
  const heatOpacity = (t) => 0.14 + t * 0.76;
  const heatColor = (t) => (t ? alpha(C.accentFill, heatOpacity(t)) : C.cardInner);
  const heatText = (t) => (t ? readableOn(C.accentFill, heatOpacity(t), C.card) : C.text2);

  return (
    <View style={{ padding: S.md }}>
      <View style={{ flexDirection: 'row', marginBottom: S.xxs }}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <Text key={`${d}${i}`} style={[T.label, { color: C.text3, flex: 1, textAlign: 'center' }]}>{d}</Text>
        ))}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {cells.map((cell) => {
          if (cell.empty) {
            return <View key={cell.key} style={{ padding: 2, width: '14.28%' }}><View style={{ aspectRatio: 1 }} /></View>;
          }
          const isToday = cell.day === today;
          const isPicked = picked === cell.day;
          const t = level(cell.amount);
          return (
            <TouchableOpacity
              key={cell.key}
              accessibilityRole="button"
              accessibilityLabel={`${new Date(year, month, cell.day).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}, ${cell.amount ? currency.format(cell.amount) : 'no spending'}`}
              style={{ padding: 2, width: '14.28%' }}
              onPress={() => { Haptics.selectionAsync(); setPicked(isPicked ? null : cell.day); }}
              activeOpacity={0.7}
            >
              <View style={{
                alignItems: 'center',
                aspectRatio: 1,
                backgroundColor: heatColor(t),
                borderColor: isPicked ? C.text1 : isToday ? C.text2 : 'transparent',
                borderRadius: R.sm,
                borderWidth: isPicked || isToday ? 1 : 0,
                justifyContent: 'center',
              }}>
                <Text style={[T.label, { color: heatText(t), fontVariant: ['tabular-nums'] }]}>{cell.day}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={{ alignItems: 'center', flexDirection: 'row', gap: S.xs, marginTop: S.sm }}>
        <Text style={[T.label, { color: C.text3 }]}>Less</Text>
        {[0.15, 0.4, 0.65, 1].map((t) => (
          <View key={t} style={{ backgroundColor: heatColor(t), borderRadius: 2, flex: 1, height: 6 }} />
        ))}
        <Text style={[T.label, { color: C.text3 }]}>More</Text>
      </View>

      {picked != null && (
        <View style={{ alignItems: 'center', borderTopColor: C.divider, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', marginTop: S.sm, paddingTop: S.sm }}>
          <Text style={[T.body, { color: C.text2 }]}>
            {new Date(year, month, picked).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
          </Text>
          {dayTotals[picked]
            ? <Money value={dayTotals[picked]} variant="amount" color={C.text1} />
            : <Text style={[T.body, { color: C.text3 }]}>No spending</Text>}
        </View>
      )}
    </View>
  );
}

// This month's spending per day of month: { [day]: total }.
function monthDayTotals(transactions) {
  const now = new Date();
  const map = {};
  transactions.forEach((t) => {
    if (!(t.amount < 0)) return;
    const d = toLocalDate(t.date);
    if (!d || d.getMonth() !== now.getMonth() || d.getFullYear() !== now.getFullYear()) return;
    map[d.getDate()] = (map[d.getDate()] || 0) + Math.abs(t.amount);
  });
  return map;
}

// ─── Vertical monthly history bars ────────────────────────────────────────────
// Neutral bars; the current month is the one accent.
function MonthlyHistoryChart({ data, C }) {
  const chrono = [...data].reverse();
  const max = Math.max(...chrono.map((m) => m.total), 1);
  return (
    <View style={{ alignItems: 'flex-end', flexDirection: 'row', gap: S.xs, height: 156, padding: S.md }}>
      {chrono.map((m) => {
        const h = Math.max((m.total / max) * 100, m.total ? 6 : 2);
        const isLatest = m.key === data[0]?.key;
        return (
          <View key={m.key} accessible accessibilityLabel={`${m.label}, ${currency.format(m.total)}`} style={{ alignItems: 'center', flex: 1, height: '100%', justifyContent: 'flex-end' }}>
            <Text style={[T.label, { color: isLatest ? C.text1 : C.text3, fontSize: 11, fontVariant: ['tabular-nums'], marginBottom: S.xxs }]} numberOfLines={1}>
              {compactCurrency.format(m.total)}
            </Text>
            <View style={{ backgroundColor: isLatest ? C.accentFill : C.cardInner, borderRadius: 4, height: `${h * 0.72}%`, width: '72%' }} />
            <Text style={[T.label, { color: isLatest ? C.text1 : C.text3, marginTop: S.xs }]} numberOfLines={1}>
              {m.label.split(' ')[0]}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

// ─── Weekday spending bars ────────────────────────────────────────────────────
// Only the peak day is labelled with an amount, so the chart stays readable.
function WeekdaySpendChart({ dowData, C }) {
  return (
    <View style={{ alignItems: 'flex-end', flexDirection: 'row', gap: S.xs, height: 132 }}>
      {dowData.map((day) => (
        <View key={day.label} accessible accessibilityLabel={`${day.full}, ${currency.format(day.total)}`} style={{ alignItems: 'center', flex: 1, height: '100%', justifyContent: 'flex-end' }}>
          {day.isPeak && (
            <Text style={[T.label, { color: C.text1, fontSize: 11, fontVariant: ['tabular-nums'], marginBottom: S.xxs }]} numberOfLines={1}>
              {compactCurrency.format(day.total)}
            </Text>
          )}
          <View style={{
            backgroundColor: day.isPeak ? C.accentFill : C.cardInner,
            borderRadius: 4,
            height: `${Math.max(day.pct * 72, day.total ? 6 : 2)}%`,
            width: '72%',
          }} />
          <Text style={[T.label, { color: day.isPeak ? C.text1 : C.text3, marginTop: S.xs }]}>{day.label}</Text>
        </View>
      ))}
    </View>
  );
}

// ─── Balance card ─────────────────────────────────────────────────────────────
// A dark "ink" object in both themes; everything on it uses the dark palette.
function BalanceCard({ stats, visible, onToggleVisible }) {
  const { C } = useTheme();
  const INK = darkColors;
  const negative = stats.balance < 0;

  return (
    <View
      accessible={false}
      style={[{ backgroundColor: C.balanceCard, borderColor: C.inkBorder, borderRadius: R.lg, borderWidth: StyleSheet.hairlineWidth, padding: S.lg, paddingTop: S.md }, elevation(C, 2)]}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: HIT }}>
        <Text style={[T.caption, { color: INK.onInk2 }]}>Balance</Text>
        {onToggleVisible ? (
          <TouchableOpacity
            onPress={onToggleVisible}
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Hide balance' : 'Show balance'}
            style={{ alignItems: 'center', height: HIT, justifyContent: 'center', marginRight: -S.sm, width: HIT }}
          >
            <Ionicons name={visible ? 'eye-outline' : 'eye-off-outline'} size={18} color={INK.onInk2} />
          </TouchableOpacity>
        ) : (
          <Ionicons name="flash" size={16} color={INK.accent} accessibilityElementsHidden importantForAccessibility="no" />
        )}
      </View>

      <Money value={stats.balance} variant="display" color={INK.onInk} minorColor={INK.onInk2} hidden={!visible} animate />
      {negative && visible && (
        <Text style={[T.caption, { color: INK.expense, marginTop: S.xxs }]}>You have spent more than you have recorded as income.</Text>
      )}

      <View style={{ flexDirection: 'row', gap: S.xl, marginTop: S.xl }}>
        <View style={{ flex: 1 }}>
          <Text style={[T.caption, { color: INK.onInk2, marginBottom: 2 }]}>Income</Text>
          <Money value={stats.income} variant="amount" color={INK.onInk} minorColor={INK.onInk2} hidden={!visible} compact />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[T.caption, { color: INK.onInk2, marginBottom: 2 }]}>Expenses</Text>
          <Money value={stats.expense} variant="amount" color={INK.onInk} minorColor={INK.onInk2} hidden={!visible} compact />
        </View>
      </View>
    </View>
  );
}

// Equal-width secondary action: plain surface, hairline, icon + label.
function QuickAction({ icon, iconColor, label, onPress, accessibilityLabel }) {
  const { C } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      onPress={onPress}
      style={[{ alignItems: 'center', backgroundColor: C.card, borderColor: C.border, borderRadius: R.md, borderWidth: StyleSheet.hairlineWidth, flex: 1, flexDirection: 'row', gap: S.xs, justifyContent: 'center', minHeight: 48, paddingHorizontal: S.xs }, elevation(C)]}
    >
      <Ionicons name={icon} size={18} color={iconColor} />
      <Text style={[T.bodyStrong, { color: C.text1 }]} numberOfLines={1}>{label}</Text>
    </PressableScale>
  );
}

// ─── Dashboard Screen ─────────────────────────────────────────────────────────
function DashboardScreen({ wallet }) {
  const { C } = useTheme();
  useCurrency();
  const navigation = useNavigation();
  const { insight, monthlyBudget, stats, adjustMonthlyBudget, openTransactionModal, openSmartCapture, goals, openGoalModal, categoryBudgets, openCategoryBudgetModal, hideBalanceFeature } = wallet;
  const healthScore = calculateHealthScore(stats, monthlyBudget);
  const scoreColor = healthScore >= 70 ? C.income : healthScore >= 40 ? C.amber : C.expense;
  const scoreLabel = healthScore >= 80 ? 'Excellent' : healthScore >= 60 ? 'Good' : healthScore >= 40 ? 'Fair' : 'Needs work';
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState(String(monthlyBudget));
  const [balanceVisible, setBalanceVisible] = useState(false);
  const activeLimits = Object.entries(categoryBudgets).filter(([, limit]) => limit > 0);

  // When feature is disabled, always show balances; when re-enabled, start hidden again
  useEffect(() => {
    if (!hideBalanceFeature) setBalanceVisible(true);
    else setBalanceVisible(false);
  }, [hideBalanceFeature]);

  const commitBudget = async () => {
    const val = parseAmount(budgetInput);
    if (Number.isFinite(val) && val > 0) adjustMonthlyBudget(val);
    setEditingBudget(false);
  };

  const tap = (fn) => () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); fn(); };
  const over = stats.remainingBudget < 0;

  const { savings, openSavingsModal } = wallet;
  const savedTotal = savings.reduce((s, e) => (e.type === 'deposit' ? s + e.amount : s - e.amount), 0);
  const deposited = savings.filter((e) => e.type === 'deposit').reduce((s, e) => s + e.amount, 0);
  const withdrawn = savings.filter((e) => e.type === 'withdrawal').reduce((s, e) => s + e.amount, 0);
  const recentSavings = savings.slice(0, 4);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <MeshBackground blobs="default" isDark={C.isDark} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: S.gutter, paddingTop: S.xs, paddingBottom: TAB_BAR_HEIGHT + S.x4 }}>
        <AppHeader onSettingsPress={() => navigation.navigate('Settings')} />

        <BalanceCard stats={stats} visible={balanceVisible} onToggleVisible={hideBalanceFeature ? () => setBalanceVisible((v) => !v) : null} />

        <View style={{ flexDirection: 'row', gap: S.xs, marginTop: S.md }}>
          <QuickAction icon="add" iconColor={C.income} label="Income" accessibilityLabel="Add income" onPress={tap(() => openTransactionModal('income'))} />
          <QuickAction icon="remove" iconColor={C.expense} label="Expense" accessibilityLabel="Add expense" onPress={tap(() => openTransactionModal('expense'))} />
          <QuickAction icon="chatbox-ellipses-outline" iconColor={C.text2} label="Message" accessibilityLabel="Add from message" onPress={tap(openSmartCapture)} />
        </View>

        {/* ── This month ── */}
        <SectionHeader title="This month" />
        <Group>
          <View style={{ padding: S.md, gap: S.xs }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[T.caption, { color: C.text2 }]}>Monthly budget</Text>
              {balanceVisible && !editingBudget && (
                <TextAction
                  label="Edit"
                  accessibilityLabel="Edit monthly budget"
                  onPress={() => { setBudgetInput(String(monthlyBudget)); setEditingBudget(true); }}
                />
              )}
            </View>
            {editingBudget && balanceVisible ? (
              <View style={{ alignItems: 'center', borderBottomColor: C.accent, borderBottomWidth: 1, flexDirection: 'row', gap: S.xs }}>
                <Text style={[T.amountLarge, { color: C.text2 }]}>{getCurrencySymbol()}</Text>
                <TextInput
                  style={[T.amountLarge, { color: C.text1, flex: 1, paddingVertical: S.xs }]}
                  value={budgetInput}
                  onChangeText={setBudgetInput}
                  keyboardType="number-pad"
                  autoFocus
                  selectionColor={C.accent}
                  accessibilityLabel="Monthly budget"
                  onBlur={commitBudget}
                  onSubmitEditing={commitBudget}
                />
              </View>
            ) : balanceVisible ? (
              <View style={{ alignItems: 'baseline', flexDirection: 'row', flexWrap: 'wrap', gap: S.xs }}>
                <Money value={Math.abs(stats.remainingBudget)} variant="amountLarge" color={over ? C.expense : C.text1} />
                <Text style={[T.caption, { color: C.text2 }]}>
                  {over ? 'over' : 'left of'} {currency.format(monthlyBudget)}
                </Text>
              </View>
            ) : (
              <Text style={[T.amountLarge, { color: C.text1 }]}>••••••</Text>
            )}
            <View style={{ marginTop: S.xxs }}>
              <Bar percent={balanceVisible ? stats.budgetUsedPercent : 0} color={over ? C.expense : C.accentFill} />
            </View>
          </View>
          <Divider />
          <ListRow
            label="Category limits"
            value={activeLimits.length ? `${activeLimits.length} set` : 'None'}
            onPress={openCategoryBudgetModal}
          />
          <Divider />
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 52, paddingHorizontal: S.md }}>
            <Text style={[T.body, { color: C.text1 }]}>Spending health</Text>
            {stats.count ? (
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: S.xs }}>
                <View style={{ backgroundColor: scoreColor, borderRadius: 4, height: 8, width: 8 }} />
                <Text style={[T.bodyStrong, { color: C.text1, fontVariant: ['tabular-nums'] }]}>{healthScore} · {scoreLabel}</Text>
              </View>
            ) : (
              <Text style={[T.body, { color: C.text3 }]}>No entries yet</Text>
            )}
          </View>
          <Divider />
          <View style={{ flexDirection: 'row', gap: S.sm, padding: S.md }}>
            <Ionicons name={insight.icon} size={18} color={C.text2} style={{ marginTop: 2 }} />
            <View style={{ flex: 1 }}>
              <Text style={[T.bodyStrong, { color: C.text1 }]}>{insight.title}</Text>
              <Text style={[T.caption, { color: C.text2, marginTop: 2 }]}>{insight.body}</Text>
            </View>
          </View>
        </Group>

        {/* ── Category limits ── */}
        {activeLimits.length > 0 && (
          <>
            <SectionHeader title="Category limits" actions={[{ label: 'Edit', onPress: openCategoryBudgetModal }]} />
            <Group>
              {activeLimits.map(([cat, limit], i) => {
                const spent = stats.categorySpend?.[cat] || 0;
                const isOver = spent > limit;
                return (
                  <View key={cat}>
                    {i > 0 && <Divider />}
                    <View style={{ gap: S.xs, paddingHorizontal: S.md, paddingVertical: S.sm }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={[T.body, { color: C.text1 }]}>{cat}</Text>
                        <Text style={[T.caption, { color: isOver ? C.expense : C.text2, fontVariant: ['tabular-nums'] }]}>
                          {compactCurrency.format(spent)} of {compactCurrency.format(limit)}
                        </Text>
                      </View>
                      <Bar percent={(spent / limit) * 100} color={isOver ? C.expense : C.text2} />
                    </View>
                  </View>
                );
              })}
            </Group>
          </>
        )}

        {/* ── Goals ── */}
        <SectionHeader title="Goals" actions={goals.length ? [{ label: 'New goal', onPress: openGoalModal }] : []} />
        <Group>
          {goals.length === 0 ? (
            <EmptyRow text="Save toward something specific." action="Add a goal" onPress={openGoalModal} />
          ) : goals.map((g, i) => (
            <View key={g.id}>
              {i > 0 && <Divider inset={S.md + 20 + S.sm} />}
              <GoalRow goal={g} onDelete={wallet.deleteGoal} onEdit={wallet.openGoalEditor} />
            </View>
          ))}
        </Group>

        {/* ── Savings ── */}
        <SectionHeader
          title="Savings"
          actions={[
            { label: 'Withdraw', onPress: () => openSavingsModal('withdrawal') },
            { label: 'Deposit', onPress: () => openSavingsModal('deposit') },
          ]}
        />
        <Group>
          {savings.length === 0 ? (
            <EmptyRow text="Money you set aside shows up here." action="Make a deposit" onPress={() => openSavingsModal('deposit')} />
          ) : (
            <>
              <View style={{ alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'space-between', padding: S.md }}>
                <View style={{ flexShrink: 1 }}>
                  <Text style={[T.caption, { color: C.text2, marginBottom: 2 }]}>Total saved</Text>
                  <Money value={savedTotal} variant="amountLarge" color={savedTotal < 0 ? C.expense : C.text1} />
                  {savedTotal < 0 && <Text style={[T.caption, { color: C.expense, marginTop: 2 }]}>Withdrawals exceed deposits</Text>}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Text style={[T.caption, { color: C.text2, fontVariant: ['tabular-nums'] }]}>In {compactCurrency.format(deposited)}</Text>
                  <Text style={[T.caption, { color: C.text2, fontVariant: ['tabular-nums'] }]}>Out {compactCurrency.format(withdrawn)}</Text>
                </View>
              </View>
              {recentSavings.map((entry) => {
                const isDeposit = entry.type === 'deposit';
                return (
                  <View key={entry.id}>
                    <Divider />
                    <View style={{ alignItems: 'center', flexDirection: 'row', gap: S.sm, minHeight: 56, paddingHorizontal: S.md, paddingVertical: S.xs }}>
                      <View style={{ flex: 1 }}>
                        <Text style={[T.body, { color: C.text1 }]} numberOfLines={1}>{entry.note || (isDeposit ? 'Deposit' : 'Withdrawal')}</Text>
                        <Text style={[T.caption, { color: C.text3 }]}>{new Date(entry.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
                      </View>
                      <Money value={isDeposit ? entry.amount : -entry.amount} variant="amount" color={isDeposit ? C.income : C.text1} signed />
                    </View>
                  </View>
                );
              })}
            </>
          )}
        </Group>
      </ScrollView>
    </SafeAreaView>
  );
}

// A tappable list row: label left, value + chevron right.
function ListRow({ label, value, onPress }) {
  const { C } = useTheme();
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      onPress={onPress}
      activeOpacity={0.6}
      style={{ alignItems: 'center', flexDirection: 'row', gap: S.xs, minHeight: 52, paddingHorizontal: S.md }}
    >
      <Text style={[T.body, { color: C.text1, flex: 1 }]}>{label}</Text>
      {!!value && <Text style={[T.body, { color: C.text2 }]}>{value}</Text>}
      <Ionicons name="chevron-forward" size={16} color={C.text3} />
    </TouchableOpacity>
  );
}

// Quiet empty state: one line, one action.
function EmptyRow({ text, action, onPress }) {
  const { C } = useTheme();
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: S.sm, justifyContent: 'space-between', minHeight: 56, paddingHorizontal: S.md, paddingVertical: S.xs }}>
      <Text style={[T.body, { color: C.text2, flex: 1 }]}>{text}</Text>
      <TextAction label={action} onPress={onPress} />
    </View>
  );
}

// ─── Analytics Screen ─────────────────────────────────────────────────────────
function AnalyticsScreen({ wallet }) {
  const { C } = useTheme();
  const { code: currencyCode } = useCurrency();
  const { monthlyBudget, stats, transactions, categoryBudgets } = wallet;
  const [selectedSegment, setSelectedSegment] = useState(null);
  const [simulateMode, setSimulateMode] = useState(false);
  const [simOverrides, setSimOverrides] = useState({});
  const [piePeriod, setPiePeriod] = useState('month'); // 'month' | 'all'

  const smartInsights = useMemo(() => generateSmartInsights(transactions), [transactions, currencyCode]);
  const health = useMemo(() => getHealthScoreDetails(stats, monthlyBudget), [stats, monthlyBudget]);
  const scoreColor = health.score >= 70 ? C.income : health.score >= 40 ? C.amber : C.expense;

  const { pieData, pieTotal } = useMemo(
    () => buildCategoryPie(transactions, { monthOnly: piePeriod === 'month', C }),
    [transactions, piePeriod, C],
  );

  // What-If must always use this month — never all-time totals labeled as "/month"
  const { pieData: monthPieData } = useMemo(
    () => buildCategoryPie(transactions, { monthOnly: true, C }),
    [transactions, C],
  );
  const hasPieData = pieData.length > 0;
  const hasMonthPie = monthPieData.length > 0;

  useEffect(() => {
    setSelectedSegment(null);
    setSimOverrides({});
    setSimulateMode(false);
  }, [piePeriod]);

  useEffect(() => {
    if (selectedSegment != null && selectedSegment >= pieData.length) {
      setSelectedSegment(null);
    }
  }, [pieData, selectedSegment]);

  const monthlyBreakdown = useMemo(() => {
    const groups = {};
    transactions.forEach((t) => {
      if (!(t.amount < 0)) return;
      const d = toLocalDate(t.date);
      if (!d) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
      if (!groups[key]) groups[key] = { key, label, total: 0 };
      groups[key].total += Math.abs(t.amount);
    });
    return Object.values(groups).sort((a, b) => b.key.localeCompare(a.key)).slice(0, 6);
  }, [transactions]);

  const simSavings = useMemo(() => {
    if (!simulateMode) return null;
    let saved = 0;
    monthPieData.forEach((item) => {
      const override = simOverrides[item.category];
      if (override !== undefined) saved += Math.max(item.amount - override, 0);
    });
    return saved;
  }, [simulateMode, simOverrides, monthPieData]);

  const monthComparison = useMemo(() => {
    const now = new Date();
    const curM = now.getMonth(), curY = now.getFullYear();
    const prevM = curM === 0 ? 11 : curM - 1;
    const prevY = curM === 0 ? curY - 1 : curY;
    let curIncome = 0, curExpense = 0, prevIncome = 0, prevExpense = 0;
    transactions.forEach((t) => {
      const d = toLocalDate(t.date);
      if (!d) return;
      const m = d.getMonth(), y = d.getFullYear();
      if (m === curM && y === curY) { if (t.amount >= 0) curIncome += t.amount; else curExpense += Math.abs(t.amount); }
      if (m === prevM && y === prevY) { if (t.amount >= 0) prevIncome += t.amount; else prevExpense += Math.abs(t.amount); }
    });
    const pctChange = (cur, prev) => prev === 0 ? null : Math.round(((cur - prev) / prev) * 100);
    return {
      curIncome, curExpense, prevIncome, prevExpense,
      curSavings: curIncome - curExpense,
      prevSavings: prevIncome - prevExpense,
      incomeChange: pctChange(curIncome, prevIncome),
      expenseChange: pctChange(curExpense, prevExpense),
      savingsChange: pctChange(curIncome - curExpense, prevIncome - prevExpense),
      hasPrevData: prevIncome > 0 || prevExpense > 0,
      prevMonthLabel: new Date(prevY, prevM, 1).toLocaleDateString('en-IN', { month: 'short' }),
      curMonthLabel: new Date(curY, curM, 1).toLocaleDateString('en-IN', { month: 'short' }),
    };
  }, [transactions]);

  const dowData = useMemo(() => {
    const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const totals = Array(7).fill(0);
    transactions.forEach((t) => {
      if (!(t.amount < 0)) return;
      const d = toLocalDate(t.date);
      if (!d) return;
      totals[d.getDay()] += Math.abs(t.amount);
    });
    const maxVal = Math.max(...totals, 1);
    const peakIdx = totals.indexOf(Math.max(...totals));
    return DAY_SHORT.map((label, i) => ({
      label,
      full: DAY_NAMES[i],
      total: totals[i],
      pct: totals[i] / maxVal,
      isPeak: i === peakIdx && totals[i] > 0,
    }));
  }, [transactions]);

  const topExpenses = useMemo(() => {
    const now = new Date();
    const curM = now.getMonth(), curY = now.getFullYear();
    return transactions
      .filter((t) => {
        if (!(t.amount < 0)) return false;
        const d = toLocalDate(t.date);
        return d && d.getMonth() === curM && d.getFullYear() === curY;
      })
      .sort((a, b) => a.amount - b.amount)
      .slice(0, 5);
  }, [transactions]);

  const catBudgetRows = useMemo(() => {
    if (!categoryBudgets || !Object.keys(categoryBudgets).length) return [];
    return Object.entries(categoryBudgets)
      .map(([cat, budget]) => ({ cat, budget, spent: stats.categorySpend?.[cat] || 0 }))
      .filter((r) => r.budget > 0)
      .sort((a, b) => (b.spent / b.budget) - (a.spent / a.budget));
  }, [categoryBudgets, stats.categorySpend]);

  const flowMax = Math.max(stats.monthIncome, stats.monthExpense, 1);
  const netMonth = stats.monthIncome - stats.monthExpense;
  const peakDay = dowData.find((d) => d.isPeak);
  const dayTotals = useMemo(() => monthDayTotals(transactions), [transactions]);
  const monthSpend = Object.values(dayTotals).reduce((sum, v) => sum + v, 0);
  const selected = selectedSegment !== null ? pieData[selectedSegment] : null;

  const summary = [
    { label: 'Entries', value: String(stats.count) },
    { label: 'Per day', value: compactCurrency.format(stats.dailyAverageExpense) },
    { label: 'Top category', value: monthPieData[0]?.category || stats.topCategory?.category || '—' },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <MeshBackground blobs="analytics" isDark={C.isDark} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: S.gutter, paddingTop: S.md, paddingBottom: TAB_BAR_HEIGHT + S.x4 }}>
        <Text accessibilityRole="header" style={[T.title, { color: C.text1 }]}>Spending</Text>

        {/* Summary: three figures in one row, divided by hairlines */}
        <Group style={{ flexDirection: 'row', marginTop: S.md }}>
          {summary.map((item, i) => (
            <View key={item.label} style={{ borderLeftColor: C.divider, borderLeftWidth: i ? StyleSheet.hairlineWidth : 0, flex: 1, padding: S.md }}>
              <Text style={[T.caption, { color: C.text2 }]}>{item.label}</Text>
              <Text style={[T.bodyStrong, { color: C.text1, fontVariant: ['tabular-nums'], marginTop: 2 }]} numberOfLines={1}>{item.value}</Text>
            </View>
          ))}
        </Group>

        {/* Income and spending this month */}
        <SectionHeader title="Income and spending" />
        <Group style={{ gap: S.md, padding: S.md }}>
          {[
            { label: 'Income', amount: stats.monthIncome, color: C.income },
            { label: 'Spending', amount: stats.monthExpense, color: C.expense },
          ].map((bar) => (
            <View key={bar.label} style={{ gap: S.xs }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[T.body, { color: C.text1 }]}>{bar.label}</Text>
                <Money value={bar.amount} variant="amount" color={C.text1} />
              </View>
              <Bar percent={Math.max((bar.amount / flowMax) * 100, bar.amount ? 2 : 0)} color={bar.color} />
            </View>
          ))}
          <View style={{ alignItems: 'baseline', borderTopColor: C.divider, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', paddingTop: S.sm }}>
            <Text style={[T.body, { color: C.text2 }]}>Net</Text>
            <Money value={netMonth} variant="amountLarge" color={netMonth >= 0 ? C.income : C.expense} signed />
          </View>
        </Group>

        {/* Calendar */}
        <SectionHeader title={new Date().toLocaleDateString('en-IN', { month: 'long' })} />
        <Group>
          <View style={{ alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: S.md, paddingTop: S.md }}>
            <Text style={[T.caption, { color: C.text2 }]}>Spent so far</Text>
            <Money value={monthSpend} variant="amount" color={C.text1} />
          </View>
          <SpendingHeatmap transactions={transactions} dayTotals={dayTotals} C={C} />
        </Group>

        {/* Categories */}
        <SectionHeader title="Where it goes" />
        <Group style={{ padding: S.md }}>
          <Segmented
            options={[{ value: 'month', label: 'This month' }, { value: 'all', label: 'All time' }]}
            value={piePeriod}
            onChange={(key) => { Haptics.selectionAsync(); setPiePeriod(key); setSelectedSegment(null); }}
          />
          <View style={{ alignItems: 'center', justifyContent: 'center', marginTop: S.md }}>
            <InteractiveDonutChart data={pieData} total={pieTotal} selectedSegment={selectedSegment} onSelectSegment={setSelectedSegment} C={C} />
            <View pointerEvents="none" style={{ alignItems: 'center', position: 'absolute', width: 132 }}>
              <Text style={[T.caption, { color: C.text2, textAlign: 'center' }]} numberOfLines={1}>{selected ? selected.category : piePeriod === 'month' ? 'This month' : 'All time'}</Text>
              <Money value={selected ? selected.amount : pieTotal} variant="amountLarge" color={C.text1} compact={!selected} />
              {selected && <Text style={[T.caption, { color: C.text2 }]}>{Math.round(selected.percentage)}%</Text>}
            </View>
          </View>

          {hasPieData ? (
            <View style={{ marginTop: S.sm }}>
              {pieData.map((item, i) => {
                const active = selectedSegment === i;
                return (
                  <TouchableOpacity
                    key={item.category}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${item.category}, ${Math.round(item.percentage)} percent, ${currency.format(item.amount)}`}
                    activeOpacity={0.6}
                    onPress={() => { Haptics.selectionAsync(); setSelectedSegment(active ? null : i); }}
                    style={{ alignItems: 'center', borderTopColor: C.divider, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, flexDirection: 'row', gap: S.sm, minHeight: 48 }}
                  >
                    <View style={{ backgroundColor: item.color, borderRadius: 4, height: 8, opacity: selectedSegment === null || active ? 1 : 0.35, width: 8 }} />
                    <Text style={[active ? T.bodyStrong : T.body, { color: C.text1, flex: 1 }]} numberOfLines={1}>{item.category}</Text>
                    <Text style={[T.caption, { color: C.text2, fontVariant: ['tabular-nums'], textAlign: 'right', width: 40 }]}>{Math.round(item.percentage)}%</Text>
                    <Money value={item.amount} variant="amount" color={C.text1} compact style={{ minWidth: 64, textAlign: 'right' }} />
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <Text style={[T.body, { color: C.text2, marginTop: S.md, textAlign: 'center' }]}>Add an expense to see where your money goes.</Text>
          )}
        </Group>

        {/* Spending health */}
        <SectionHeader title="Spending health" />
        <Group>
          <View style={{ alignItems: 'baseline', flexDirection: 'row', gap: S.xs, padding: S.md, paddingBottom: S.xs }}>
            <Text style={[T.amountLarge, { color: C.text1 }]}>{health.score}</Text>
            <Text style={[T.body, { color: C.text2 }]}>of 100 · {health.label === 'Needs Work' ? 'Needs work' : health.label === 'No Data' ? 'No data yet' : health.label}</Text>
          </View>
          <Text style={[T.caption, { color: C.text2, paddingHorizontal: S.md, paddingBottom: S.sm }]}>Based on this month's savings, budget, balance and income.</Text>
          {health.factors.map((f) => (
            <View key={f.label}>
              <Divider />
              <View style={{ gap: S.xs, paddingHorizontal: S.md, paddingVertical: S.sm }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={[T.body, { color: C.text1 }]}>{f.label}</Text>
                  <Text style={[T.caption, { color: C.text2, fontVariant: ['tabular-nums'] }]}>{f.pts} of {f.max}</Text>
                </View>
                <Bar percent={(f.pts / f.max) * 100} color={scoreColor} />
                <Text style={[T.caption, { color: C.text3 }]}>{f.hint}</Text>
              </View>
            </View>
          ))}
        </Group>

        {/* Patterns */}
        {smartInsights.length > 0 && (
          <>
            <SectionHeader title="Patterns" />
            <Group>
              {smartInsights.map((ins, i) => (
                <View key={ins.title}>
                  {i > 0 && <Divider inset={S.md + 18 + S.sm} />}
                  <View style={{ flexDirection: 'row', gap: S.sm, padding: S.md }}>
                    <Ionicons name={ins.icon} size={18} color={C.text2} style={{ marginTop: 2 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={[T.bodyStrong, { color: C.text1 }]}>{ins.title}</Text>
                      <Text style={[T.caption, { color: C.text2, marginTop: 2 }]}>{ins.body}</Text>
                    </View>
                  </View>
                </View>
              ))}
            </Group>
          </>
        )}

        {/* Month vs last month */}
        {monthComparison.hasPrevData && (
          <>
            <SectionHeader title={`${monthComparison.curMonthLabel} compared with ${monthComparison.prevMonthLabel}`} />
            <Group style={{ paddingHorizontal: S.md }}>
              <View style={{ flexDirection: 'row', paddingTop: S.sm, paddingBottom: S.xs }}>
                <View style={{ flex: 1 }} />
                {[monthComparison.prevMonthLabel, monthComparison.curMonthLabel, 'Change'].map((h, i) => (
                  <Text key={h} style={[T.label, { color: C.text3, textAlign: 'right', width: i === 2 ? 60 : 72 }]}>{h}</Text>
                ))}
              </View>
              {[
                { label: 'Income', cur: monthComparison.curIncome, prev: monthComparison.prevIncome, change: monthComparison.incomeChange, positiveIsGood: true },
                { label: 'Spending', cur: monthComparison.curExpense, prev: monthComparison.prevExpense, change: monthComparison.expenseChange, positiveIsGood: false },
                { label: 'Net', cur: monthComparison.curSavings, prev: monthComparison.prevSavings, change: monthComparison.savingsChange, positiveIsGood: true },
              ].map((row) => {
                const isGood = row.change === null ? null : row.positiveIsGood ? row.change > 0 : row.change < 0;
                const changeColor = isGood === null ? C.text3 : isGood ? C.income : C.expense;
                return (
                  <View key={row.label} style={{ alignItems: 'center', borderTopColor: C.divider, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 48 }}>
                    <Text style={[T.body, { color: C.text1, flex: 1 }]}>{row.label}</Text>
                    <Text style={[T.amount, { color: C.text2, textAlign: 'right', width: 72 }]}>{compactCurrency.format(Math.abs(row.prev))}</Text>
                    <Text style={[T.amount, { color: C.text1, textAlign: 'right', width: 72 }]}>{compactCurrency.format(Math.abs(row.cur))}</Text>
                    <Text style={[T.amount, { color: changeColor, textAlign: 'right', width: 60 }]}>
                      {row.change === null ? '—' : `${row.change > 0 ? '+' : row.change < 0 ? '−' : ''}${Math.abs(row.change)}%`}
                    </Text>
                  </View>
                );
              })}
            </Group>
          </>
        )}

        {/* Weekday */}
        {transactions.some((t) => t.amount < 0) && (
          <>
            <SectionHeader title="By weekday" />
            <Group style={{ padding: S.md }}>
              <WeekdaySpendChart dowData={dowData} C={C} />
              {peakDay && (
                <Text style={[T.caption, { color: C.text2, marginTop: S.sm }]}>{peakDay.full} is your highest-spending day.</Text>
              )}
            </Group>
          </>
        )}

        {/* Biggest expenses */}
        {topExpenses.length > 0 && (
          <>
            <SectionHeader title="Largest this month" />
            <Group>
              {topExpenses.map((t, i) => (
                <View key={t.id}>
                  {i > 0 && <Divider />}
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: S.sm, minHeight: 56, paddingHorizontal: S.md, paddingVertical: S.xs }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[T.body, { color: C.text1 }]} numberOfLines={1}>{t.note || t.category}</Text>
                      <Text style={[T.caption, { color: C.text3 }]}>{t.category} · {new Date(t.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</Text>
                    </View>
                    <Money value={Math.abs(t.amount)} variant="amount" color={C.text1} />
                  </View>
                </View>
              ))}
            </Group>
          </>
        )}

        {/* Budget vs actual */}
        {catBudgetRows.length > 0 && (
          <>
            <SectionHeader title="Limits used" />
            <Group>
              {catBudgetRows.map((row, i) => {
                const pct = Math.min((row.spent / row.budget) * 100, 100);
                const over = row.spent > row.budget;
                return (
                  <View key={row.cat}>
                    {i > 0 && <Divider />}
                    <View style={{ gap: S.xs, paddingHorizontal: S.md, paddingVertical: S.sm }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={[T.body, { color: C.text1 }]}>{row.cat}</Text>
                        <Text style={[T.caption, { color: over ? C.expense : C.text2, fontVariant: ['tabular-nums'] }]}>
                          {over ? 'Over · ' : ''}{compactCurrency.format(row.spent)} of {compactCurrency.format(row.budget)}
                        </Text>
                      </View>
                      <Bar percent={pct} color={over ? C.expense : C.text2} />
                    </View>
                  </View>
                );
              })}
            </Group>
          </>
        )}

        {/* What if */}
        {hasMonthPie && (
          <>
            <SectionHeader
              title="What if"
              actions={[{ label: simulateMode ? 'Reset' : 'Try it', onPress: () => { Haptics.selectionAsync(); setSimulateMode((v) => !v); setSimOverrides({}); } }]}
            />
            <Group style={{ padding: S.md }}>
              {!simulateMode ? (
                <Text style={[T.body, { color: C.text2 }]}>See how much you would save by spending less in a category this month.</Text>
              ) : (
                <>
                  {monthPieData.map((item, i) => {
                    const override = simOverrides[item.category] ?? item.amount;
                    const diff = item.amount - override;
                    return (
                      <View key={item.category} style={{ borderTopColor: C.divider, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, gap: S.xs, paddingVertical: S.sm }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={[T.body, { color: C.text1 }]}>{item.category}</Text>
                          <Text style={[T.caption, { color: diff > 0 ? C.income : C.text2, fontVariant: ['tabular-nums'] }]}>
                            {compactCurrency.format(override)}{diff > 0 ? ` · saves ${compactCurrency.format(diff)}` : ''}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'center', flexDirection: 'row', gap: S.xs }}>
                          <StepButton icon="remove" label={`Spend less on ${item.category}`} onPress={() => setSimOverrides((o) => ({ ...o, [item.category]: Math.max((o[item.category] ?? item.amount) - 500, 0) }))} />
                          <View style={{ flex: 1 }}>
                            <Bar percent={(override / Math.max(item.amount, 1)) * 100} color={C.text2} />
                          </View>
                          <StepButton icon="add" label={`Spend more on ${item.category}`} onPress={() => setSimOverrides((o) => ({ ...o, [item.category]: Math.min((o[item.category] ?? item.amount) + 500, item.amount) }))} />
                        </View>
                      </View>
                    );
                  })}
                  {simSavings !== null && simSavings > 0 && (
                    <View style={{ borderTopColor: C.divider, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: S.sm }}>
                      <Text style={[T.bodyStrong, { color: C.income }]}>Save {currency.format(simSavings)} a month</Text>
                      <Text style={[T.caption, { color: C.text2, marginTop: 2 }]}>{currency.format(simSavings * 12)} over a year.</Text>
                    </View>
                  )}
                </>
              )}
            </Group>
          </>
        )}

        {/* Monthly history */}
        {monthlyBreakdown.length > 1 && (
          <>
            <SectionHeader title="Monthly spending" />
            <Group>
              <MonthlyHistoryChart data={monthlyBreakdown} C={C} />
            </Group>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// 44pt round stepper button (What if).
function StepButton({ icon, label, onPress }) {
  const { C } = useTheme();
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => { Haptics.selectionAsync(); onPress(); }}
      style={{ alignItems: 'center', borderColor: C.border, borderRadius: HIT / 2, borderWidth: StyleSheet.hairlineWidth, height: HIT, justifyContent: 'center', width: HIT }}
    >
      <Ionicons name={icon} size={18} color={C.text1} />
    </TouchableOpacity>
  );
}

// ─── Activity Screen ──────────────────────────────────────────────────────────
// The list owns the title, search and filters so the whole screen scrolls as one.
function ActivityScreen({ wallet }) {
  const { C } = useTheme();
  const { activeFilter, clearTransactions, deleteTransaction, editTransaction, importTransactions, openTransactionModal, openSmartCapture, searchQuery, setActiveFilter, setSearchQuery, transactions } = wallet;
  const tap = (fn) => () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); fn(); };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <MeshBackground blobs="activity" isDark={C.isDark} />
      <TransactionList
        transactions={transactions}
        deleteTransaction={deleteTransaction}
        editTransaction={editTransaction}
        activeFilter={activeFilter}
        setActiveFilter={setActiveFilter}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        importTransactions={importTransactions}
        onClearAll={clearTransactions}
        onAddEntry={tap(() => openTransactionModal('expense'))}
        headerExtra={(
          <View style={{ flexDirection: 'row', gap: S.xs }}>
            <QuickAction icon="add" iconColor={C.income} label="Income" accessibilityLabel="Add income" onPress={tap(() => openTransactionModal('income'))} />
            <QuickAction icon="remove" iconColor={C.expense} label="Expense" accessibilityLabel="Add expense" onPress={tap(() => openTransactionModal('expense'))} />
            <QuickAction icon="chatbox-ellipses-outline" iconColor={C.text2} label="Message" accessibilityLabel="Add from message" onPress={tap(openSmartCapture)} />
          </View>
        )}
      />
    </SafeAreaView>
  );
}

// ─── Tab Bar ──────────────────────────────────────────────────────────────────
// Flat bar, hairline on top, five equal tabs. The active tab is the one place
// the accent appears; no spotlight, rings, glow or looping motion.
const TAB_BAR_HEIGHT = 56;
const TAB_CFG = {
  Dashboard: { on: 'home',      off: 'home-outline',      label: 'Home'     },
  Activity:  { on: 'receipt',   off: 'receipt-outline',   label: 'Activity' },
  Cards:     { on: 'card',      off: 'card-outline',      label: 'Cards'    },
  Bills:     { on: 'pricetag',  off: 'pricetag-outline',  label: 'Bills'    },
  Analytics: { on: 'bar-chart', off: 'bar-chart-outline', label: 'More'     },
};

function CustomTabBar({ state, navigation }) {
  const { C } = useTheme();
  const insets = useSafeAreaInsets();
  const activeRouteName = state.routes[state.index].name;
  const tabs = state.routes.filter((r) => TAB_CFG[r.name]);

  return (
    <View
      accessibilityRole="tablist"
      style={{
        backgroundColor: C.tab,
        borderTopColor: C.tabBorder,
        borderTopWidth: StyleSheet.hairlineWidth,
        bottom: 0,
        flexDirection: 'row',
        left: 0,
        paddingBottom: insets.bottom,
        paddingLeft: insets.left,
        paddingRight: insets.right,
        position: 'absolute',
        right: 0,
      }}
    >
      {tabs.map((route) => {
        const focused = activeRouteName === route.name;
        const cfg = TAB_CFG[route.name];
        const color = focused ? C.accent : C.text3;
        return (
          <TouchableOpacity
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={cfg.label}
            activeOpacity={0.6}
            onPress={() => {
              if (!focused) Haptics.selectionAsync();
              navigation.navigate(route.name);
            }}
            style={{ alignItems: 'center', flex: 1, gap: 2, height: TAB_BAR_HEIGHT, justifyContent: 'center' }}
          >
            <Ionicons name={focused ? cfg.on : cfg.off} size={22} color={color} />
            <Text style={[T.label, { color: focused ? C.accent : C.text2, fontSize: 11, lineHeight: 14 }]}>{cfg.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ─── Main App ─────────────────────────────────────────────────────────────────
function MainApp({ locked = false }) {
  const { C } = useTheme();
  const { code: currencyCode } = useCurrency();
  const { hasUpdate, latestVersion, downloadUrl, dismiss } = useUpdateChecker();
  const [transactions, setTransactions] = useState([]);
  const [goals, setGoals] = useState([]);
  const [savings, setSavings] = useState([]);
  const [isSavingsModalVisible, setSavingsModalVisible] = useState(false);
  const [savingsModalType, setSavingsModalType] = useState('deposit');
  const [bills, setBills] = useState([]);
  const [categoryBudgets, setCategoryBudgets] = useState({});
  const [isModalVisible, setModalVisible] = useState(false);
  const [isGoalModalVisible, setGoalModalVisible] = useState(false);
  const [editingGoal, setEditingGoal] = useState(null);
  const [isCategoryBudgetModalVisible, setCategoryBudgetModalVisible] = useState(false);
  const [transactionType, setTransactionType] = useState('expense');
  const [transactionCategory, setTransactionCategory] = useState('');
  const [transactionAmount, setTransactionAmount] = useState('');
  const [transactionNote, setTransactionNote] = useState('');
  const [transactionDate, setTransactionDate] = useState(new Date().toISOString());
  const [transactionRecurring, setTransactionRecurring] = useState(null);
  const [editingTransaction, setEditingTransaction] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [monthlyBudget, setMonthlyBudget] = useState(DEFAULT_MONTHLY_BUDGET);
  const [confettiGoal, setConfettiGoal] = useState(null);
  const dismissGoalToast = useCallback(() => setConfettiGoal(null), []);
  const [hideBalanceFeature, setHideBalanceFeature] = useState(false);
  const [dailySpendLimit, setDailySpendLimit] = useState(0);
  const [showBackupReminder, setShowBackupReminder] = useState(false);
  const [isCaptureVisible, setCaptureVisible] = useState(false);
  const [captureShare, setCaptureShare] = useState(null);
  const [appActiveTick, setAppActiveTick] = useState(0);

  // Saves are refused until stored data has loaded, and for any key that could
  // not be read, so in-memory empty state can never overwrite real records.
  const walletLoadedRef = useRef(false);
  const blockedKeysRef = useRef(new Set());

  const canWrite = (key) => {
    if (!walletLoadedRef.current) {
      Alert.alert('Still loading', 'Your wallet is still loading. Please try again in a moment.');
      return false;
    }
    if (blockedKeysRef.current.has(key)) {
      Alert.alert(
        'Saving paused',
        `${WALLET_KEY_LABELS[key] || 'This data'} could not be read, so saving to it is paused to protect your records. Restore a backup from Settings to recover.`,
      );
      return false;
    }
    return true;
  };

  useEffect(() => {
    const load = async () => {
      try {
        const { values, failedKeys } = await loadWalletData();
        setTransactions(values.transactions.map(normalizeTransaction));
        if (values.monthlyBudget != null) setMonthlyBudget(values.monthlyBudget);
        setGoals(values.goals);
        setCategoryBudgets(values.categoryBudgets);
        setBills(values.bills);
        setSavings(values.savings);
        if (values.hideBalanceFeature != null) setHideBalanceFeature(values.hideBalanceFeature);
        if (values.dailySpendLimit != null) setDailySpendLimit(values.dailySpendLimit);
        blockedKeysRef.current = new Set(failedKeys);
        walletLoadedRef.current = true;
        if (failedKeys.length) {
          Alert.alert(
            'Some data could not be read',
            `${failedKeys.map((k) => WALLET_KEY_LABELS[k] || k).join(', ')} could not be loaded. The stored data has been kept unchanged and a copy was saved. Saving to it is paused so nothing is overwritten — restore a backup from Settings to recover.`,
          );
        }
      } catch {
        // Storage itself failed: keep saving disabled so nothing is overwritten.
        Alert.alert('Load error', 'Could not load wallet data. Your data has not been changed. Please restart the app.');
      }
      // Request notification permission once so bill reminders can fire
      requestNotificationPermission().catch(() => {});
    };
    load();
  }, []);

  useEffect(() => {
    if (!transactions.length && !bills.length && !goals.length) return;
    (async () => {
      if (await shouldShowBackupReminder()) setShowBackupReminder(true);
    })();
  }, [transactions.length, bills.length, goals.length]);

  const stats = useMemo(() => buildStats(transactions, monthlyBudget), [monthlyBudget, transactions]);
  // currencyCode is a dependency because the insight text embeds formatted amounts.
  const insight = useMemo(() => buildInsight(stats, monthlyBudget, transactions.length), [monthlyBudget, stats, transactions.length, currencyCode]);
  const streak = useMemo(() => calculateStreak(transactions, monthlyBudget), [transactions, monthlyBudget]);

  // Re-schedule when the currency changes so notification text uses the new symbol.
  useEffect(() => {
    scheduleDailyReview(stats).catch(() => {});
  }, [stats, currencyCode]);

  useEffect(() => {
    scheduleBillReminders(bills).catch(() => {});
  }, [bills, currencyCode]);

  const resetForm = () => {
    setTransactionType('expense');
    setTransactionCategory('');
    setTransactionAmount('');
    setTransactionNote('');
    setTransactionDate(new Date().toISOString());
    setTransactionRecurring(null);
    setEditingTransaction(null);
  };

  const openTransactionModal = (type) => { setTransactionType(type); setModalVisible(true); };
  const openSmartCapture = () => { setCaptureShare(null); setCaptureVisible(true); };

  // Text or an image shared into Thunder Wallet opens Smart Capture. Shared
  // content is not read while the PIN lock is showing.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setAppActiveTick((t) => t + 1);
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    // Wait while locked, or while a manual entry is open so nothing typed is lost.
    if (locked || isModalVisible) return;
    const share = readIncomingShare();
    if (!share) return;
    clearIncomingShare(); // handled once; the content itself stays in memory only
    setCaptureShare(share);
    setCaptureVisible(true);
  }, [appActiveTick, locked, isModalVisible]);

  const editTransaction = (tx) => {
    setEditingTransaction(tx);
    setTransactionType(tx.type);
    setTransactionCategory(tx.category);
    setTransactionAmount(String(Math.abs(tx.amount)));
    setTransactionNote(tx.note || '');
    setTransactionDate(tx.date);
    setTransactionRecurring(tx.recurring || null);
    setModalVisible(true);
  };

  const openGoalModal = () => { setEditingGoal(null); setGoalModalVisible(true); };
  const openGoalEditor = (goal) => { setEditingGoal(goal); setGoalModalVisible(true); };
  const openCategoryBudgetModal = () => setCategoryBudgetModalVisible(true);

  const persistTransactions = async (next) => {
    if (!canWrite(STORAGE_KEY)) return false;
    setTransactions(next);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return true;
  };
  const importTransactions = async (incoming) => {
    const next = [...incoming.map(normalizeTransaction), ...transactions];
    await persistTransactions(next);
  };
  const persistGoals = async (next) => {
    if (!canWrite(GOALS_KEY)) return false;
    setGoals(next);
    await AsyncStorage.setItem(GOALS_KEY, JSON.stringify(next));
  };

  const persistSavings = async (next) => {
    if (!canWrite(SAVINGS_KEY)) return false;
    setSavings(next);
    await AsyncStorage.setItem(SAVINGS_KEY, JSON.stringify(next));
  };

  const addSavingsEntry = async (entry) => {
    await persistSavings([entry, ...savings]);
  };

  const openSavingsModal = (type) => { setSavingsModalType(type); setSavingsModalVisible(true); };

  const adjustMonthlyBudget = async (val) => {
    if (!canWrite(BUDGET_KEY)) return;
    const next = Math.max(500, val);
    setMonthlyBudget(next);
    await AsyncStorage.setItem(BUDGET_KEY, String(next));
  };

  const saveCategoryBudgets = async (budgets) => {
    if (!canWrite(CAT_BUDGETS_KEY)) return;
    setCategoryBudgets(budgets);
    await AsyncStorage.setItem(CAT_BUDGETS_KEY, JSON.stringify(budgets));
  };

  const persistBills = async (next) => {
    if (!canWrite(BILLS_KEY)) return false;
    setBills(next);
    await AsyncStorage.setItem(BILLS_KEY, JSON.stringify(next));
  };

  const addBill = async (bill) => {
    await persistBills([bill, ...bills]);
  };

  const updateBill = async (updated) => {
    await persistBills(bills.map((b) => (b.id === updated.id ? { ...b, ...updated, id: b.id } : b)));
  };

  const deleteBill = async (id) => {
    if (!canWrite(STORAGE_KEY) || !canWrite(BILLS_KEY)) return; // both keys change together
    // Remove every auto-created payment transaction for this bill (id: bill_<id>_YYYY-MM)
    const nextTx = transactions.filter((t) => !t.id.startsWith(`bill_${id}_`));
    if (nextTx.length !== transactions.length) {
      if (!(await persistTransactions(nextTx))) return;
    }
    await persistBills(bills.filter((b) => b.id !== id));
  };

  const markBillPaid = async (bill) => {
    if (!canWrite(STORAGE_KEY) || !canWrite(BILLS_KEY)) return; // both keys change together
    const { periodKey } = getBillingPeriod(bill);
    const now = new Date();
    const txId = `bill_${bill.id}_${periodKey}`;

    // Create expense transaction
    const tx = normalizeTransaction({
      id: txId,
      type: 'expense',
      category: bill.category || 'Bills',
      amount: bill.amount,
      note: bill.name,
      date: now.toISOString(),
      recurring: null,
    });
    const nextTx = [tx, ...transactions.filter((t) => t.id !== txId)];
    if (!(await persistTransactions(nextTx))) return;

    // Mark bill as paid for the current billing period
    const nextBills = bills.map((b) =>
      b.id === bill.id
        ? { ...b, paidMonths: { ...b.paidMonths, [periodKey]: { paidAt: now.toISOString(), txId } } }
        : b
    );
    await persistBills(nextBills);
  };

  const markBillUnpaid = async (bill) => {
    if (!canWrite(STORAGE_KEY) || !canWrite(BILLS_KEY)) return; // both keys change together
    const { periodKey } = getBillingPeriod(bill);
    const txId = bill.paidMonths?.[periodKey]?.txId;

    // Remove the auto-created transaction if it exists
    if (txId) {
      if (!(await persistTransactions(transactions.filter((t) => t.id !== txId)))) return;
    }

    // Remove this period from paidMonths
    const nextBills = bills.map((b) => {
      if (b.id !== bill.id) return b;
      const { [periodKey]: _removed, ...rest } = b.paidMonths || {};
      return { ...b, paidMonths: rest };
    });
    await persistBills(nextBills);
  };

  const addTransaction = async () => {
    const amount = parseAmount(transactionAmount);
    if (!transactionCategory.trim()) { Alert.alert('Missing category', 'Choose or type a category.'); return; }
    if (!Number.isFinite(amount) || amount <= 0) { Alert.alert('Invalid amount', 'Amount must be greater than zero.'); return; }

    const txData = {
      id: editingTransaction ? editingTransaction.id : `${Date.now()}`,
      category: transactionCategory.trim(),
      amount: transactionType === 'expense' ? -Math.abs(amount) : Math.abs(amount),
      note: transactionNote.trim(),
      type: transactionType,
      date: transactionDate,
      recurring: transactionRecurring,
    };

    try {
      let next;
      if (editingTransaction) {
        // Spread first so optional fields (Smart Capture's merchant/references) survive an edit.
        next = transactions.map((t) => t.id === editingTransaction.id ? { ...t, ...txData } : t);
      } else {
        next = [txData, ...transactions];
      }
      if (!(await persistTransactions(next))) return; // keep the form so nothing typed is lost
      resetForm();
      setModalVisible(false);

      // Daily spend limit check — only for new expenses, not edits
      if (transactionType === 'expense' && !editingTransaction) alertIfDailyLimitReached(next);
    } catch { Alert.alert('Save error', 'Could not save transaction.'); }
  };

  const alertIfDailyLimitReached = (next) => {
    if (!(dailySpendLimit > 0)) return;
    const todayStr = localDateStr(new Date());
    const todayTotal = next
      .filter(t => localDateStr(new Date(t.date)) === todayStr && t.amount < 0)
      .reduce((s, t) => s + Math.abs(t.amount), 0);
    if (todayTotal >= dailySpendLimit) {
      setTimeout(() => {
        Alert.alert(
          'Daily Limit Reached',
          `You've spent ${currency.format(todayTotal)} today, exceeding your daily limit of ${currency.format(dailySpendLimit)}.`,
          [{ text: 'OK' }]
        );
      }, 350);
    }
  };

  // Smart Capture saves a reviewed, user-confirmed transaction through the same
  // guarded write as manual entry. Returns false if nothing was saved.
  const saveCapturedTransaction = async (tx) => {
    try {
      const next = [normalizeTransaction(tx), ...transactions];
      if (!(await persistTransactions(next))) return false;
      if (tx.type === 'expense') alertIfDailyLimitReached(next);
      return true;
    } catch {
      Alert.alert('Save error', 'Could not save transaction.');
      return false;
    }
  };

  const deleteTransaction = async (id) => {
    try { await persistTransactions(transactions.filter((t) => t.id !== id)); }
    catch { Alert.alert('Delete error', 'Could not delete transaction.'); }
  };

  const clearTransactions = () => {
    if (!transactions.length) return;
    Alert.alert('Delete all entries?', 'Every income and expense entry will be removed. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete all', style: 'destructive', onPress: async () => { try { await persistTransactions([]); } catch { Alert.alert('Could not delete entries', 'Nothing was removed. Try again.'); } } },
    ]);
  };

  const addGoal = async (goal) => {
    const next = [goal, ...goals];
    await persistGoals(next);
  };

  const updateGoal = async (goal) => {
    await persistGoals(goals.map((g) => (g.id === goal.id ? goal : g)));
  };

  const deleteGoal = (id) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert('Remove goal?', 'This goal will be deleted.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => { await persistGoals(goals.filter((g) => g.id !== id)); } },
    ]);
  };

  // Check if any goal just hit completion (single batch write)
  useEffect(() => {
    const newlyDone = goals.filter((g) => g.savedAmount >= g.target && !g.celebratedAt);
    if (!newlyDone.length) return;
    setConfettiGoal(newlyDone[0]);
    persistGoals(
      goals.map((goal) =>
        newlyDone.some((n) => n.id === goal.id)
          ? { ...goal, celebratedAt: new Date().toISOString() }
          : goal
      )
    );
  }, [goals]);

  const resetAllData = async () => {
    try {
      await Promise.all([
        AsyncStorage.removeItem(STORAGE_KEY),
        AsyncStorage.removeItem(BUDGET_KEY),
        AsyncStorage.removeItem(GOALS_KEY),
        AsyncStorage.removeItem(CAT_BUDGETS_KEY),
        AsyncStorage.removeItem(BILLS_KEY),
        AsyncStorage.removeItem(SAVINGS_KEY),
        AsyncStorage.removeItem(HIDE_BALANCE_KEY),
        AsyncStorage.removeItem(DAILY_LIMIT_KEY),
        AsyncStorage.removeItem(MERCHANT_MEMORY_KEY),
        clearStoredPin(),
        clearAllCardData(),
      ]);
      setTransactions([]);
      setMonthlyBudget(DEFAULT_MONTHLY_BUDGET);
      setGoals([]);
      setCategoryBudgets({});
      setBills([]);
      setSavings([]);
      setHideBalanceFeature(false);
      setDailySpendLimit(0);
      // Keys were explicitly cleared by the user, so saving is safe again.
      // (Any *__unreadable_backup copies are intentionally kept.)
      blockedKeysRef.current = new Set();
    } catch { Alert.alert('Reset error', 'Could not reset data.'); return false; }
    try {
      await deleteAllExports();
    } catch {
      Alert.alert('Some files are left', 'Your data was cleared, but some export copies inside the app could not be deleted. Try the reset again.');
      return false;
    }
    return true;
  };

  const wallet = {
    activeFilter, adjustMonthlyBudget, clearTransactions, deleteTransaction, editTransaction,
    deleteGoal, goals, insight, monthlyBudget, openTransactionModal, openSmartCapture, openGoalModal, openGoalEditor,
    openCategoryBudgetModal, categoryBudgets, searchQuery, setActiveFilter, setSearchQuery,
    stats, streak, transactions, importTransactions,
    bills, addBill, updateBill, deleteBill, markBillPaid, markBillUnpaid,
    savings, openSavingsModal,
    hideBalanceFeature, setHideBalanceFeature,
    dailySpendLimit, setDailySpendLimit,
  };

  const onRestoreData = (data) => {
    // A confirmed restore rewrote every wallet key, so saving is safe again.
    blockedKeysRef.current = new Set();
    walletLoadedRef.current = true;
    if (data.transactions) setTransactions(data.transactions.map(normalizeTransaction));
    if (data.monthlyBudget != null) setMonthlyBudget(data.monthlyBudget);
    if (data.goals) setGoals(data.goals);
    if (data.categoryBudgets) setCategoryBudgets(data.categoryBudgets);
    if (data.bills) setBills(data.bills);
    if (data.savings) setSavings(data.savings);
    if (data.hideBalanceFeature != null) setHideBalanceFeature(data.hideBalanceFeature);
    if (data.dailySpendLimit != null) setDailySpendLimit(data.dailySpendLimit);
  };

  return (
    <View style={{ backgroundColor: C.bg, flex: 1 }}>
      <Tab.Navigator
        tabBar={(props) => <CustomTabBar {...props} />}
        screenOptions={{ headerShown: false }}
      >
        <Tab.Screen name="Dashboard">{() => <DashboardScreen wallet={wallet} />}</Tab.Screen>
        <Tab.Screen name="Activity">{() => <ActivityScreen wallet={wallet} />}</Tab.Screen>
        <Tab.Screen name="Cards" component={CardScreen} />
        <Tab.Screen name="Bills">{() => (
          <BillsScreen
            bills={wallet.bills}
            onAddBill={wallet.addBill}
            onUpdateBill={wallet.updateBill}
            onDeleteBill={wallet.deleteBill}
            onMarkPaid={wallet.markBillPaid}
            onMarkUnpaid={wallet.markBillUnpaid}
          />
        )}</Tab.Screen>
        <Tab.Screen name="Analytics">{() => <AnalyticsScreen wallet={wallet} />}</Tab.Screen>
        {/* Settings hidden from tab bar — opened via gear icon in dashboard header */}
        <Tab.Screen name="Settings">{() => (
          <SettingsScreen
            resetAllData={resetAllData}
            hideBalanceFeature={hideBalanceFeature}
            onHideBalanceChange={setHideBalanceFeature}
            dailySpendLimit={dailySpendLimit}
            onDailyLimitChange={(val) => { setDailySpendLimit(val); AsyncStorage.setItem(DAILY_LIMIT_KEY, String(val)); }}
            onRestoreData={onRestoreData}
          />
        )}</Tab.Screen>
      </Tab.Navigator>

      <TransactionModal
        isModalVisible={isModalVisible}
        toggleModal={() => { resetForm(); setModalVisible(false); }}
        transactionType={transactionType}
        setTransactionType={setTransactionType}
        transactionCategory={transactionCategory}
        setTransactionCategory={setTransactionCategory}
        transactionAmount={transactionAmount}
        setTransactionAmount={setTransactionAmount}
        transactionNote={transactionNote}
        setTransactionNote={setTransactionNote}
        transactionDate={transactionDate}
        setTransactionDate={setTransactionDate}
        transactionRecurring={transactionRecurring}
        setTransactionRecurring={setTransactionRecurring}
        addTransaction={addTransaction}
        editingTransaction={editingTransaction}
      />

      <SmartCaptureModal
        visible={isCaptureVisible}
        initialShare={captureShare}
        transactions={transactions}
        onSave={saveCapturedTransaction}
        onClose={() => { setCaptureVisible(false); setCaptureShare(null); }}
      />

      <GoalModal visible={isGoalModalVisible} goal={editingGoal} onClose={() => setGoalModalVisible(false)} onAdd={addGoal} onUpdate={updateGoal} />
      <AddSavingsModal visible={isSavingsModalVisible} type={savingsModalType} onClose={() => setSavingsModalVisible(false)} onSave={addSavingsEntry} />

      <CategoryBudgetModal
        visible={isCategoryBudgetModalVisible}
        onClose={() => setCategoryBudgetModalVisible(false)}
        categoryBudgets={categoryBudgets}
        onSave={saveCategoryBudgets}
        C={C}
      />

      <GoalReachedToast goal={confettiGoal} onDismiss={dismissGoalToast} />

      <UpdateModal
        visible={hasUpdate}
        latestVersion={latestVersion}
        downloadUrl={downloadUrl}
        onDismiss={dismiss}
      />

      <BackupReminderModal
        visible={showBackupReminder && !hasUpdate && !isCaptureVisible}
        onDismiss={() => setShowBackupReminder(false)}
      />
    </View>
  );
}

// ─── Business Logic ───────────────────────────────────────────────────────────
function buildStats(transactions, monthlyBudget) {
  const now = new Date();
  const cm = now.getMonth(), cy = now.getFullYear(), de = now.getDate();
  const dim = new Date(cy, cm + 1, 0).getDate();
  const expCats = {};
  const categorySpend = {};
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(cy, cm, de - (6 - i));
    return { key: localDateStr(d), label: d.toLocaleDateString('en-IN', { weekday: 'short' }), total: 0 };
  });
  const weekMap = weekDays.reduce((m, d) => { m[d.key] = d; return m; }, {});
  const totals = transactions.reduce((s, t) => {
    const d = new Date(t.date), itm = d.getMonth() === cm && d.getFullYear() === cy, dk = localDateStr(d);
    if (t.amount >= 0) { s.income += t.amount; if (itm) s.monthIncome += t.amount; }
    else {
      const abs = Math.abs(t.amount);
      s.expense += abs;
      expCats[t.category || 'Other'] = (expCats[t.category || 'Other'] || 0) + abs;
      if (itm) { s.monthExpense += abs; categorySpend[t.category] = (categorySpend[t.category] || 0) + abs; }
      if (weekMap[dk]) weekMap[dk].total += abs;
    }
    return s;
  }, { income: 0, expense: 0, monthExpense: 0, monthIncome: 0 });

  const todayStr = localDateStr(now);
  const todaySpend = transactions.filter((t) => localDateStr(new Date(t.date)) === todayStr && t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);

  const topCategories = Object.entries(expCats).sort(([, a], [, b]) => b - a).slice(0, 6).map(([category, amount]) => ({ amount, category, percentage: totals.expense ? (amount / totals.expense) * 100 : 0 }));
  const projectedExpense = totals.monthExpense ? (totals.monthExpense / de) * dim : 0;
  const remainingBudget = monthlyBudget - totals.monthExpense;
  const dailyBudgetLeft = Math.max(remainingBudget, 0) / Math.max(dim - de + 1, 1);

  return {
    ...totals,
    balance: totals.income - totals.expense,
    budgetUsedPercent: Math.min((totals.monthExpense / monthlyBudget) * 100, 100),
    categorySpend,
    count: transactions.length,
    dailyAverageExpense: totals.monthExpense / Math.max(de, 1),
    dailyBudgetLeft,
    daysLeft: Math.max(dim - de + 1, 1),
    projectedExpense,
    remainingBudget,
    savingsRate: totals.monthIncome ? ((totals.monthIncome - totals.monthExpense) / totals.monthIncome) * 100 : 0,
    todaySpend,
    topCategories,
    topCategory: topCategories[0],
    weekDays,
    weekMaxSpend: Math.max(...weekDays.map((d) => d.total), 1),
    weekSpend: weekDays.reduce((s, d) => s + d.total, 0),
  };
}

function buildInsight(stats, monthlyBudget, count) {
  if (!count) return { icon: 'create-outline', title: 'No entries yet', body: 'Add income and expenses to see how your budget is tracking.' };
  if (stats.projectedExpense > monthlyBudget) return { icon: 'alert-circle-outline', title: 'On track to overspend', body: `Projected spend is ${currency.format(stats.projectedExpense)} this month.` };
  if (stats.savingsRate >= 25) return { icon: 'shield-checkmark-outline', title: 'Saving well', body: `Saving ${Math.round(stats.savingsRate)}% of this month's income.` };
  return { icon: 'calendar-outline', title: 'Daily allowance', body: `${currency.format(stats.dailyBudgetLeft)} a day keeps you within budget.` };
}

function calculateHealthScore(stats, monthlyBudget) {
  return getHealthScoreDetails(stats, monthlyBudget).score;
}

function getHealthScoreDetails(stats, monthlyBudget) {
  if (!stats.count) {
    return { score: 0, label: 'No Data', factors: [] };
  }

  const savingsPts = Math.min(Math.max(stats.savingsRate, 0) * 1.0, 40);
  let budgetPts = 0;
  if (stats.budgetUsedPercent <= 80) budgetPts = 30;
  else if (stats.budgetUsedPercent <= 100) budgetPts = Math.max(0, 30 - (stats.budgetUsedPercent - 80) * 1.5);
  const balancePts = stats.balance > 0 ? 20 : 0;
  const incomePts = stats.monthIncome > 0 ? 10 : 0;
  const score = Math.min(100, Math.max(0, Math.round(savingsPts + budgetPts + balancePts + incomePts)));
  const label = score >= 80 ? 'Excellent' : score >= 60 ? 'Good' : score >= 40 ? 'Fair' : 'Needs Work';

  return {
    score,
    label,
    factors: [
      { label: 'Savings rate', pts: Math.round(savingsPts), max: 40, hint: `${Math.round(Math.max(stats.savingsRate, 0))}% of income` },
      { label: 'Budget adherence', pts: Math.round(budgetPts), max: 30, hint: `${Math.round(stats.budgetUsedPercent)}% of budget used` },
      { label: 'Positive balance', pts: balancePts, max: 20, hint: stats.balance > 0 ? 'In the green' : 'Balance is negative' },
      { label: 'Income logged', pts: incomePts, max: 10, hint: stats.monthIncome > 0 ? 'Income recorded this month' : 'Add income entries' },
    ],
  };
}

export default MainApp;
