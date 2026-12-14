import React, { useEffect, useState } from 'react';
import { ScrollView, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from './ThemeContext';
import { formatMoney, useCurrency } from './CurrencyContext';
import { expenseCategories, incomeCategories } from './Categories';
import { HIT, S } from './Tokens';
import { Button, Chip, FieldLabel, Input, Segmented, Sheet } from './Sheet';

// Quick-pick amounts. These are typing shortcuts only, sized for each currency's
// everyday values; they never alter stored amounts.
const AMOUNT_PRESETS_INR = {
  expense: ['100', '250', '500', '1000'],
  income: ['1000', '5000', '15000', '30000'],
};
const AMOUNT_PRESETS_DEFAULT = {
  expense: ['10', '25', '50', '100'],
  income: ['500', '1000', '2000', '3000'],
};

const RECURRING_OPTIONS = [
  { key: null, label: 'One-time' },
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
];

function DatePicker({ value, onChange }) {
  const [inputVal, setInputVal] = useState(() => {
    const d = new Date(value);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  });

  // Sync display text when value prop changes (e.g. when editing an existing transaction)
  useEffect(() => {
    const d = new Date(value);
    setInputVal(`${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`);
  }, [value]);

  const commitDate = (text) => {
    setInputVal(text);
    const parts = text.trim().split('/');
    if (parts.length === 3) {
      const d = new Date(+parts[2], +parts[1] - 1, +parts[0]);
      if (!Number.isNaN(d.getTime())) onChange(d.toISOString());
    }
  };

  const quickDates = [
    { label: 'Today', date: new Date() },
    { label: 'Yesterday', date: (() => { const d = new Date(); d.setDate(d.getDate() - 1); return d; })() },
    { label: '2 days ago', date: (() => { const d = new Date(); d.setDate(d.getDate() - 2); return d; })() },
  ];

  return (
    <View style={{ marginTop: S.lg }}>
      <FieldLabel>Date</FieldLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.xs, marginBottom: S.xs }}>
        {quickDates.map((q) => {
          const iso = q.date.toISOString();
          const isActive = value.slice(0, 10) === iso.slice(0, 10);
          return (
            <Chip
              key={q.label}
              label={q.label}
              selected={isActive}
              onPress={() => {
                Haptics.selectionAsync();
                onChange(iso);
                const d = q.date;
                setInputVal(`${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`);
              }}
            />
          );
        })}
      </View>
      <Input
        value={inputVal}
        onChangeText={commitDate}
        placeholder="DD/MM/YYYY"
        keyboardType="number-pad"
        icon="calendar-outline"
        accessibilityLabel="Date, day month year"
      />
    </View>
  );
}

const TransactionModal = ({
  isModalVisible,
  toggleModal,
  transactionType,
  setTransactionType,
  transactionCategory,
  setTransactionCategory,
  transactionAmount,
  setTransactionAmount,
  transactionNote,
  setTransactionNote,
  transactionDate,
  setTransactionDate,
  transactionRecurring,
  setTransactionRecurring,
  addTransaction,
  editingTransaction,
}) => {
  const { C } = useTheme();
  const { code: currencyCode, symbol: currencySymbol } = useCurrency();
  const amountPresets = currencyCode === 'INR' ? AMOUNT_PRESETS_INR : AMOUNT_PRESETS_DEFAULT;
  const categories = transactionType === 'income' ? incomeCategories : expenseCategories;
  const isExpense = transactionType === 'expense';
  const isEditing = !!editingTransaction;

  const handleSave = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    addTransaction();
  };

  return (
    <Sheet visible={isModalVisible} onClose={toggleModal} title={isEditing ? 'Edit entry' : 'New entry'}>
      <Segmented
        value={transactionType}
        onChange={(type) => {
          if (type === transactionType) return;
          Haptics.selectionAsync();
          setTransactionType(type);
          setTransactionCategory('');
        }}
        options={[
          { value: 'expense', label: 'Expense' },
          { value: 'income', label: 'Income' },
        ]}
      />

      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginTop: S.lg }}>
        <FieldLabel>Amount</FieldLabel>
        <Input
          large
          prefix={currencySymbol}
          placeholder="0"
          keyboardType="decimal-pad"
          value={transactionAmount}
          onChangeText={setTransactionAmount}
          accessibilityLabel="Amount"
          right={!!transactionAmount && (
            <TouchableOpacity
              onPress={() => setTransactionAmount('')}
              accessibilityRole="button"
              accessibilityLabel="Clear amount"
              style={{ alignItems: 'center', height: HIT, justifyContent: 'center', marginRight: -S.sm, width: HIT }}
            >
              <Ionicons name="close-circle" size={18} color={C.text3} />
            </TouchableOpacity>
          )}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.xs, marginTop: S.xs }}>
          {amountPresets[transactionType].map((amt) => (
            <Chip
              key={amt}
              label={formatMoney(amt, { code: currencyCode, maximumFractionDigits: 0 })}
              selected={transactionAmount === amt}
              onPress={() => { Haptics.selectionAsync(); setTransactionAmount(amt); }}
            />
          ))}
        </View>

        <View style={{ marginTop: S.lg }}>
          <FieldLabel>Category</FieldLabel>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.xs, paddingBottom: S.xs, paddingVertical: S.xxs }}>
            {categories.map((cat) => (
              <Chip
                key={cat.label}
                label={cat.label}
                icon={cat.icon}
                selected={transactionCategory === cat.label}
                onPress={() => { Haptics.selectionAsync(); setTransactionCategory(cat.label); }}
              />
            ))}
          </ScrollView>
          <Input
            placeholder="Or type a category"
            value={transactionCategory}
            onChangeText={setTransactionCategory}
            accessibilityLabel="Category"
          />
        </View>

        <DatePicker value={transactionDate} onChange={setTransactionDate} />

        <View style={{ marginTop: S.lg }}>
          <FieldLabel>Note (optional)</FieldLabel>
          <Input
            placeholder="What was this for?"
            value={transactionNote}
            onChangeText={setTransactionNote}
            multiline
            style={{ alignItems: 'flex-start', minHeight: 72 }}
            accessibilityLabel="Note"
          />
        </View>

        <View style={{ marginBottom: S.md, marginTop: S.lg }}>
          <FieldLabel>Repeat</FieldLabel>
          <Segmented
            value={transactionRecurring ?? 'none'}
            onChange={(key) => { Haptics.selectionAsync(); setTransactionRecurring(key === 'none' ? null : key); }}
            options={RECURRING_OPTIONS.map((opt) => ({ value: opt.key ?? 'none', label: opt.label }))}
          />
        </View>
      </ScrollView>

      <Button
        label={isEditing ? 'Save changes' : isExpense ? 'Save expense' : 'Save income'}
        onPress={handleSave}
        style={{ marginTop: S.sm }}
      />
    </Sheet>
  );
};

export default TransactionModal;
