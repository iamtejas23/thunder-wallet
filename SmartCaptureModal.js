import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from './ThemeContext';
import { formatMoney, getCurrencyInfo, parseAmount, useCurrency } from './CurrencyContext';
import { expenseCategories, incomeCategories } from './Categories';
import { CONFIDENCE, KIND, NOT_TRANSACTION_REASON, STATUS } from './capture/parseTransaction';
import { CAPTURE_ERROR, captureFromImage, captureFromText } from './capture/pipeline';
import { findPossibleDuplicates } from './capture/duplicates';
import { loadMerchantMemory, rememberMerchantCategory, suggestCategory } from './capture/categorySuggest';
import { buildCapturedTransaction, FORM_ERROR, FORM_WARNING, validateCaptureForm } from './capture/record';
import { deleteCachedCopy, isOcrAvailable, pickScreenshot, recognizeText } from './capture/ocr';
import { CAPTURE_CURRENCIES } from './capture/currency';

// Smart Expense Capture: screenshot or bank message → review → save.
// Everything here runs on the device. Nothing is saved until the user taps Save.

const EDITED = 'edited';

const NOTICE_TEXT = {
  [NOT_TRANSACTION_REASON.OTP]: ['This is an OTP message', 'OTP messages are sent before a payment, so they do not show that money was spent.'],
  [NOT_TRANSACTION_REASON.FAILED]: ['This payment failed', 'Failed or declined payments are not saved. If money left your account, add the bank\'s debit message instead.'],
  [NOT_TRANSACTION_REASON.REQUEST]: ['This is a payment request', 'A request asks for money but does not move it. Nothing was paid yet.'],
  [NOT_TRANSACTION_REASON.UPCOMING]: ['This payment hasn\'t happened yet', 'It is scheduled or due later. Add it once the money actually moves.'],
  [NOT_TRANSACTION_REASON.REMINDER]: ['This is a reminder or statement', 'It shows an amount due, not a completed payment.'],
  [NOT_TRANSACTION_REASON.REFUND_PENDING]: ['Refund not received yet', 'The refund has been started but not credited. Add it when the money arrives.'],
  [NOT_TRANSACTION_REASON.BALANCE_ONLY]: ['Only a balance was found', 'This message shows your account balance, not a payment.'],
  [CAPTURE_ERROR.OCR_FAILED]: ['Couldn\'t open that image', 'Try another screenshot, or paste the bank message instead.'],
  [CAPTURE_ERROR.UNREADABLE]: ['No payment details found', 'The screenshot may be blurry, cropped or not a payment screen. Try a clearer screenshot or paste the message.'],
  [CAPTURE_ERROR.OCR_UNAVAILABLE]: ['Screenshot reading isn\'t available', 'This version of the app can\'t read screenshots. Paste the bank message instead.'],
  [CAPTURE_ERROR.ACCESS_DENIED]: ['Couldn\'t open the shared image', 'Android only lets Thunder Wallet read a shared image for a short time. Share it again from the other app.'],
  [CAPTURE_ERROR.UNSUPPORTED]: ['That can\'t be read here', 'Share a payment screenshot (image) or the text of a bank message.'],
};

const FLAG_TEXT = {
  refund: 'This is a refund. It isn\'t a new expense: save it as income, or skip it if you already removed the original expense.',
  card_payment: 'This looks like a credit-card bill payment. It moves money between your accounts, so it is usually neither a new expense nor income.',
  atm: 'ATM cash withdrawal. Save it as an expense only if you track cash this way.',
  self_transfer: 'This may be a transfer between your own accounts.',
  pending: 'The payment may still be pending. Save it only if it completed.',
  amount_without_currency: 'The amount was read without a ₹ sign. Check it carefully.',
  debit_and_credit: 'The message describes money going out and coming in. Choose the type yourself.',
  refund_and_debit: 'The message mentions both a refund and a debit. Choose the type yourself.',
  date_multiple_dates: 'More than one date was found. The first one is used; check it.',
  date_month_day_order: 'The date looked like month/day and was read that way. Check it.',
  date_future: 'This date is in the future. Check it.',
  date_old: 'This date is more than a year ago. Check it.',
  date_year_assumed: 'No year was shown; the most recent matching date is used.',
  date_order_unclear: 'Dollar amounts often come with US-style dates (month/day). The date was read day/month: check it.',
  amount_format_unclear: 'The number format is unclear (for example "1.234" or "12,50"). Choose the amount that matches the message, or type it.',
  currency_dollar_unclear: '"$" is used by several currencies. Choose which dollar this was.',
  currency_unclear: 'The message mentions more than one currency. Choose the one this payment was made in.',
  amount_symbol_misread: 'Screenshots often show the ₹ sign as a "7" (₹1 is read as 71). Choose the amount that is on the screenshot, or type it.',
  amount_ocr_corrected: 'Letters in the amount were read as digits (for example O as 0). Check it carefully.',
  currency_from_upi: 'No currency was shown. This is a UPI payment, and UPI payments are in rupees (INR).',
  multiple_currencies: 'Two amounts in different currencies were found, for example a foreign purchase and the amount charged to your account. Choose the one you want to record.',
};

const pad = (n) => String(n).padStart(2, '0');
const toDateText = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
// DD/MM/YYYY → ISO, keeping the time read from the message when the day is unchanged.
const fromDateText = (text, previousIso) => {
  const m = String(text).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [+m[1], +m[2], +m[3]];
  const prev = previousIso ? new Date(previousIso) : null;
  const keepTime = prev && !Number.isNaN(prev.getTime());
  const date = new Date(y, mo - 1, d, keepTime ? prev.getHours() : 0, keepTime ? prev.getMinutes() : 0);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return date.toISOString();
};

const emptyForm = { type: null, amount: '', date: null, dateText: '', category: '', note: '', merchant: '', currency: null, currencyRequired: false };

function formFromResult(result, { allowType = true } = {}) {
  const f = result.fields;
  const amount = f.amount.value != null ? String(f.amount.value) : '';
  return {
    type: allowType ? f.type.value : null,
    amount,
    date: f.date.value,
    dateText: toDateText(f.date.value),
    category: '',
    note: f.merchant.value || '',
    merchant: f.merchant.value || '',
    // The currency the message was written in. Left empty (and required) when unclear.
    currency: f.currency?.value || null,
    currencyRequired: f.currency?.confidence === CONFIDENCE.AMBIGUOUS,
  };
}

// What the amount was read from, in plain words, for the "text that was read" section.
const ROLE_TEXT = { transaction: 'payment amount', balance: 'balance, ignored', due: 'amount due, ignored', secondary: 'fee or cashback, ignored', unlabelled: 'no label' };
function evidenceLines(r) {
  const ev = r.evidence || {};
  const out = (ev.amounts || []).slice(0, 6).map((a) => {
    const read = a.readings ? ` (could be ${a.readings.join(' or ')})` : '';
    return `Amount “${a.text.trim()}” → ${ROLE_TEXT[a.role] || a.role}${read}${a.ocrCorrected ? ', OCR-corrected' : ''}`;
  });
  (ev.ocrCorrections || []).forEach((c) => out.push(`Read “${c.from}” as “${c.to}”`));
  if (ev.direction === 'screen_header') out.push('Direction from the “To …” / “From …” heading');
  return out;
}

// Amount in a given currency; a dollar of unknown kind shows a plain "$".
const moneyIn = (value, code, fallbackCode) => (code === '$' ? `$${Number(value).toFixed(2)}` : formatMoney(value, { code: code || fallbackCode }));

function Badge({ confidence, C }) {
  const map = {
    [CONFIDENCE.HIGH]: { label: 'Found', color: C.income, bg: C.incomeBg, icon: 'checkmark-circle' },
    [CONFIDENCE.MEDIUM]: { label: 'Check', color: C.amber, bg: C.amberBg, icon: 'eye' },
    [CONFIDENCE.LOW]: { label: 'Check', color: C.amber, bg: C.amberBg, icon: 'alert-circle' },
    [CONFIDENCE.AMBIGUOUS]: { label: 'Choose', color: C.expense, bg: C.expenseBg, icon: 'help-circle' },
    [CONFIDENCE.MISSING]: { label: 'Missing', color: C.expense, bg: C.expenseBg, icon: 'alert-circle' },
    [EDITED]: { label: 'Edited', color: C.text2, bg: C.accentBg, icon: 'create' },
  };
  const b = map[confidence] || map[CONFIDENCE.MISSING];
  return (
    <View style={[styles.badge, { backgroundColor: b.bg }]} accessibilityLabel={`${b.label}`}>
      <Ionicons name={b.icon} size={11} color={b.color} />
      <Text style={[styles.badgeText, { color: b.color }]}>{b.label}</Text>
    </View>
  );
}

function FieldLabel({ text, confidence, C }) {
  return (
    <View style={styles.labelRow}>
      <Text style={[styles.label, { color: C.text1 }]}>{text}</Text>
      {confidence ? <Badge confidence={confidence} C={C} /> : null}
    </View>
  );
}

const fieldBorder = (confidence, C) => {
  if (confidence === CONFIDENCE.MISSING || confidence === CONFIDENCE.AMBIGUOUS) return `${C.expense}70`;
  if (confidence === CONFIDENCE.LOW || confidence === CONFIDENCE.MEDIUM) return `${C.amber}70`;
  return C.border;
};

export default function SmartCaptureModal({ visible, onClose, initialShare, transactions, onSave }) {
  const { C } = useTheme();
  const { code: currencyCode, symbol: currencySymbol } = useCurrency();
  const [step, setStep] = useState('choose'); // choose | paste | reading | review | notice
  const [pasteText, setPasteText] = useState('');
  const [result, setResult] = useState(null);
  const [notice, setNotice] = useState(null); // { reason, fromImage }
  const [form, setForm] = useState(emptyForm);
  const [edited, setEdited] = useState({});
  const [memory, setMemory] = useState({});
  const [suggestion, setSuggestion] = useState(null);
  const [showText, setShowText] = useState(false);
  const [saving, setSaving] = useState(false);
  const [skippedImages, setSkippedImages] = useState(0);
  const runId = useRef(0);
  const ocrAvailable = isOcrAvailable();

  const reset = () => {
    runId.current += 1;
    setStep('choose'); setPasteText(''); setResult(null); setNotice(null);
    setForm(emptyForm); setEdited({}); setSuggestion(null); setShowText(false); setSaving(false); setSkippedImages(0);
  };

  useEffect(() => {
    if (!visible) return;
    reset();
    loadMerchantMemory(AsyncStorage).then(({ memory: m }) => setMemory(m)).catch(() => {});
    if (initialShare?.kind === 'text') {
      setPasteText(initialShare.text);
      handleText(initialShare.text);
    } else if (initialShare?.kind === 'image') {
      setSkippedImages(initialShare.skipped || 0);
      handleImage(initialShare.uri, { shared: true });
    } else if (initialShare?.kind === 'unsupported') {
      setNotice({ reason: CAPTURE_ERROR.UNSUPPORTED, fromImage: true });
      setStep('notice');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialShare]);

  const close = () => { reset(); onClose(); };

  // ── Inputs ────────────────────────────────────────────────────────────────────
  const openReview = (r) => {
    setResult(r);
    if (r.status === STATUS.NOT_TRANSACTION) {
      setNotice({ reason: r.notTransaction });
      setStep('notice');
      return;
    }
    setForm(formFromResult(r));
    setEdited({});
    setStep('confirm');
  };

  function handleText(text) {
    const r = captureFromText(text);
    if (r.status === STATUS.EMPTY) {
      Alert.alert('Nothing to read', 'Paste a bank SMS or payment notification that includes the amount.');
      return;
    }
    openReview(r);
  }

  async function handleImage(uri, { shared = false } = {}) {
    const id = ++runId.current;
    setStep('reading');
    const out = await captureFromImage(uri, {
      recognize: recognizeText,
      // Only our picker's cache copy is deleted; a shared image belongs to the other app.
      cleanup: shared ? undefined : deleteCachedCopy,
    });
    if (id !== runId.current) return; // closed or restarted meanwhile
    if (!out.ok) {
      setNotice({ reason: out.error, fromImage: true });
      setStep('notice');
      return;
    }
    openReview(out.result);
  }

  const startScan = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const uri = await pickScreenshot();
      if (uri) await handleImage(uri);
    } catch {
      setNotice({ reason: CAPTURE_ERROR.OCR_FAILED, fromImage: true });
      setStep('notice');
    }
  };

  const reviewAnyway = () => {
    // Show what was read, but nothing is pre-decided: the user sets the type.
    setForm(formFromResult(result, { allowType: false }));
    setEdited({});
    setStep('review');
  };

  // ── Review state ────────────────────────────────────────────────────────────────
  const update = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setEdited((e) => ({ ...e, [field]: true }));
  };

  const categories = form.type === 'income' ? incomeCategories : expenseCategories;

  // Suggest a category whenever the merchant or type changes, unless the user picked one.
  useEffect(() => {
    if ((step !== 'review' && step !== 'confirm') || !form.type) { setSuggestion(null); return; }
    const s = suggestCategory({
      merchant: form.merchant,
      type: form.type,
      categories: categories.map((c) => c.label),
      memory,
      transactions,
    });
    setSuggestion(s);
    if (!edited.category) setForm((f) => ({ ...f, category: s ? s.category : '' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, form.type, form.merchant, memory]);

  const confidenceOf = (field) => {
    if (edited[field]) return EDITED;
    if (!result) return CONFIDENCE.MISSING;
    const f = result.fields;
    if (field === 'type') return form.type ? (f.type.value === form.type ? f.type.confidence : EDITED) : (f.type.confidence === CONFIDENCE.AMBIGUOUS ? CONFIDENCE.AMBIGUOUS : CONFIDENCE.MISSING);
    if (field === 'amount') return form.amount ? f.amount.confidence : (f.amount.confidence === CONFIDENCE.AMBIGUOUS ? CONFIDENCE.AMBIGUOUS : CONFIDENCE.MISSING);
    if (field === 'date') return form.date ? f.date.confidence : CONFIDENCE.MISSING;
    // Optional field: nothing found is not an error, so no badge.
    if (field === 'merchant') return form.merchant && f.merchant.value ? f.merchant.confidence : null;
    if (field === 'currency') {
      const c = f.currency || { value: null, confidence: CONFIDENCE.MISSING };
      if (form.currency) return form.currency === c.value ? c.confidence : EDITED;
      return form.currencyRequired ? CONFIDENCE.AMBIGUOUS : null; // not stated: wallet currency, as with manual entry
    }
    return null;
  };

  const validation = useMemo(() => validateCaptureForm({ ...form, kind: result?.kind }, { walletCurrency: currencyCode }), [form, result, currencyCode]);
  const shownCurrency = form.currency || currencyCode; // what the amount is written in
  // Amount chips: several amounts, or one amount whose number format is unclear.
  const amountChoices = result && result.fields.amount.confidence === CONFIDENCE.AMBIGUOUS ? (result.fields.amount.optionDetails || []) : [];
  // Currency chips: the message's own options first, then the wallet's, then the rest.
  const currencyChoices = [...new Set([...(result?.fields.currency?.options || []), ...(form.currency ? [form.currency] : []), currencyCode, ...CAPTURE_CURRENCIES])];
  const amountNumber = parseAmount(form.amount);

  const duplicates = useMemo(() => {
    if ((step !== 'review' && step !== 'confirm') || !form.type || !form.date) return [];
    const amount = parseAmount(form.amount);
    if (!(amount > 0)) return [];
    return findPossibleDuplicates({ type: form.type, amount, date: form.date, merchant: form.merchant, references: result?.fields.references || [], currency: form.currency }, transactions || []);
  }, [step, form.type, form.amount, form.date, form.merchant, form.currency, result, transactions]);

  const confirm = (title, message, okText) => new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: okText, onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });

  const save = async () => {
    if (saving || validation.errors.length) return;
    const w = validation.warnings;
    if (w.includes(FORM_WARNING.CREDIT_AS_EXPENSE) && !(await confirm('Save money received as an expense?', 'This message shows money coming in. Saving it as an expense will lower your balance.', 'Save as expense'))) return;
    if (w.includes(FORM_WARNING.REFUND_AS_EXPENSE) && !(await confirm('Save a refund as an expense?', 'A refund returns money to you. Saving it as an expense counts it as spending.', 'Save as expense'))) return;
    if (w.includes(FORM_WARNING.DEBIT_AS_INCOME) && !(await confirm('Save money spent as income?', 'This message shows money going out. Saving it as income will raise your balance.', 'Save as income'))) return;
    if (w.includes(FORM_WARNING.CURRENCY_MISMATCH)) {
      const asIs = Number(amountNumber).toFixed(2);
      const ok = await confirm(
        `Save a ${form.currency} amount in your ${currencyCode} wallet?`,
        `Thunder Wallet doesn't convert currencies. ${moneyIn(amountNumber, form.currency)} will be counted as ${asIs} in your totals, which are shown in ${currencyCode}. It will be marked ${form.currency} in Activity.\n\nTo record what it cost in ${currencyCode} instead, tap Edit, enter that amount and set the currency to ${currencyCode}.`,
        `Save as ${asIs}`,
      );
      if (!ok) return;
    }
    if (duplicates.length) {
      const d = duplicates[0];
      const label = d.level === 'exact' ? 'This transaction is already saved' : 'This may already be saved';
      const when = new Date(d.transaction.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      const what = `${moneyIn(Math.abs(d.transaction.amount), d.transaction.currency, currencyCode)} · ${d.transaction.category || 'Other'} · ${when}${d.transaction.note ? ` · ${d.transaction.note}` : ''}`;
      if (!(await confirm(label, `${what}\n\nSave it again anyway?`, 'Save anyway'))) return;
    }

    setSaving(true);
    try {
      const tx = buildCapturedTransaction({ ...form, references: result?.fields.references, kind: result?.kind }, { source: result?.source });
      const ok = await onSave(tx);
      if (!ok) { setSaving(false); return; } // keep everything the user entered
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (tx.merchant) rememberMerchantCategory(AsyncStorage, { merchant: tx.merchant, type: tx.type, category: tx.category }).catch(() => {});
      close();
    } catch {
      setSaving(false);
      Alert.alert('Save error', 'Could not save this transaction.');
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────────
  const typeColor = form.type === 'income' ? C.income : form.type === 'expense' ? C.expense : C.text2;

  const renderChoose = () => (
    <View>
      <OptionTile
        C={C}
        icon="scan"
        title="Scan screenshot"
        subtitle={ocrAvailable ? 'Choose a payment screenshot from your gallery' : 'Not available in this version of the app'}
        disabled={!ocrAvailable}
        onPress={startScan}
      />
      <OptionTile
        C={C}
        icon="chatbox-ellipses"
        title="Paste bank message"
        subtitle="Paste an SMS or payment notification"
        onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setStep('paste'); }}
      />
      <View style={[styles.privacy, { backgroundColor: C.cardInner, borderColor: C.border }]}>
        <Ionicons name="lock-closed" size={15} color={C.text2} />
        <Text style={[styles.privacyText, { color: C.text2 }]}>
          Read on this phone, offline. Screenshots and messages are never uploaded or stored. You review everything before it's saved.
        </Text>
      </View>
    </View>
  );

  const renderPaste = () => (
    <View>
      <Text style={[styles.label, { color: C.text1 }]}>Bank message</Text>
      <TextInput
        style={[styles.input, styles.pasteInput, { backgroundColor: C.cardInner, borderColor: C.border, color: C.text1 }]}
        placeholder="Long-press here and paste the bank SMS or payment notification"
        placeholderTextColor={C.text3}
        value={pasteText}
        onChangeText={setPasteText}
        multiline
        autoFocus
        autoCorrect={false}
        maxLength={5000}
      />
      <PrimaryButton C={C} label="Read message" icon="sparkles" disabled={!pasteText.trim()} onPress={() => handleText(pasteText)} color={C.accent} textColor={C.bg} />
      <TextButton C={C} label="Back" onPress={() => setStep('choose')} />
    </View>
  );

  const renderReading = () => (
    <View style={styles.reading}>
      <ActivityIndicator size="large" color={C.text1} />
      <Text style={[styles.readingTitle, { color: C.text1 }]}>Reading screenshot…</Text>
      <Text style={[styles.readingBody, { color: C.text2 }]}>On this phone, offline.</Text>
    </View>
  );

  const renderNotice = () => {
    const [title, body] = NOTICE_TEXT[notice?.reason] || ['Couldn\'t read that', 'Try again, or paste the bank message.'];
    const isError = Object.values(CAPTURE_ERROR).includes(notice?.reason);
    return (
      <View>
        <View style={[styles.noticeCard, { backgroundColor: C.amberBg, borderColor: `${C.amber}40` }]}>
          <Ionicons name={isError ? 'image' : 'information-circle'} size={22} color={C.amber} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.noticeTitle, { color: C.text1 }]}>{title}</Text>
            <Text style={[styles.noticeBody, { color: C.text2 }]}>{body}</Text>
          </View>
        </View>
        {isError ? (
          <>
            {notice?.reason !== CAPTURE_ERROR.OCR_UNAVAILABLE && ocrAvailable && (
              <PrimaryButton C={C} label="Try another screenshot" icon="images" onPress={startScan} color={C.accent} textColor={C.bg} />
            )}
            <TextButton C={C} label="Paste a message instead" onPress={() => setStep('paste')} />
          </>
        ) : (
          <>
            <PrimaryButton C={C} label="Done" icon="checkmark" onPress={close} color={C.accent} textColor={C.bg} />
            <TextButton C={C} label="It did happen — enter the details" onPress={reviewAnyway} />
          </>
        )}
      </View>
    );
  };

  const renderStatus = () => {
    const r = result;
    const status = r.status;
    const allGood = status === STATUS.READY && !Object.keys(edited).length;
    const banner = allGood
      ? { icon: 'checkmark-circle', color: C.income, bg: C.incomeBg, title: 'Details found', body: 'Check them, then save.' }
      : status === STATUS.NEEDS_INPUT || r.notTransaction
        ? { icon: 'alert-circle', color: C.amber, bg: C.amberBg, title: 'Some details need you', body: 'Fill in or choose the fields marked below.' }
        : { icon: 'eye', color: C.amber, bg: C.amberBg, title: 'Check the highlighted details', body: r.source === 'screenshot' ? 'Text read from a screenshot can contain mistakes.' : 'Some details were not certain.' };
    const flags = r.flags.filter((fl) => FLAG_TEXT[fl]);
    if (skippedImages > 0) flags.push('skipped_images');

    return (
      <>
        <View style={[styles.banner, { backgroundColor: banner.bg, borderColor: `${banner.color}40` }]}>
          <Ionicons name={banner.icon} size={20} color={banner.color} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.bannerTitle, { color: C.text1 }]}>{banner.title}</Text>
            <Text style={[styles.bannerBody, { color: C.text2 }]}>{banner.body}</Text>
          </View>
        </View>

        {flags.map((fl) => (
          <View key={fl} style={[styles.flag, { borderColor: C.border, backgroundColor: C.cardInner }]}>
            <Ionicons name="information-circle" size={15} color={C.blue} />
            <Text style={[styles.flagText, { color: C.text2 }]}>
              {fl === 'skipped_images' ? `${skippedImages + 1} images were shared. Only the first is read; share the others one at a time.` : FLAG_TEXT[fl]}
            </Text>
          </View>
        ))}
      </>
    );
  };

  const renderDuplicates = () => (duplicates.length > 0 ? (
    <View style={[styles.dupCard, { backgroundColor: C.amberBg, borderColor: `${C.amber}45` }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <Ionicons name="copy" size={16} color={C.amber} />
        <Text style={[styles.dupTitle, { color: C.text1 }]}>
          {duplicates[0].level === 'exact' ? 'Already saved' : 'Possible duplicate'}
        </Text>
      </View>
      {duplicates.map((d) => (
        <Text key={d.transaction.id} style={[styles.dupLine, { color: C.text2 }]}>
          {moneyIn(Math.abs(d.transaction.amount), d.transaction.currency, currencyCode)} · {d.transaction.category || 'Other'} · {new Date(d.transaction.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
          {d.transaction.note ? ` · ${d.transaction.note}` : ''}
          {d.level === 'exact' ? ' · same reference' : ''}
        </Text>
      ))}
      <Text style={[styles.dupHint, { color: C.text2 }]}>You can still save it if this is a separate payment.</Text>
    </View>
  ) : null);

  // Read-only summary of what was found: Add, Edit or Cancel. Nothing is saved without Add.
  const renderConfirm = () => {
    const f = result.fields;
    const amountValue = amountNumber;
    const row = (label, value, confidence) => (
      <View style={styles.sumRow}>
        <Text style={[styles.sumLabel, { color: C.text3 }]}>{label}</Text>
        <View style={styles.sumValueWrap}>
          <Text style={[styles.sumValue, { color: value ? C.text1 : C.text3 }]} numberOfLines={2}>{value || 'Not found'}</Text>
          {confidence ? <Badge confidence={confidence} C={C} /> : null}
        </View>
      </View>
    );
    return (
      <View>
        {renderStatus()}
        <View style={[styles.sumCard, { backgroundColor: C.cardInner, borderColor: C.border }]}>
          <View style={styles.sumHero}>
            <Text style={[styles.sumType, { color: typeColor }]}>
              {form.type === 'income' ? 'Income' : form.type === 'expense' ? 'Expense' : 'Type not decided'}
            </Text>
            <Badge confidence={confidenceOf('type')} C={C} />
          </View>
          <View style={styles.sumHero}>
            <Text style={[styles.sumAmount, { color: amountValue > 0 ? C.text1 : C.text3 }]}>
              {amountValue > 0 ? moneyIn(amountValue, form.currency || (form.currencyRequired ? '$' : null), currencyCode) : 'Amount?'}
            </Text>
            <Badge confidence={confidenceOf('amount')} C={C} />
          </View>
          {form.currency || form.currencyRequired
            ? row('Currency', form.currency ? `${form.currency}${form.currency !== currencyCode ? ` · wallet shows ${currencyCode}, not converted` : ''}` : '', confidenceOf('currency'))
            : null}
          {row(form.type === 'income' ? 'From' : 'To', form.merchant, confidenceOf('merchant'))}
          {row('Date', form.date ? new Date(form.date).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', ...(f.date.hasTime ? { hour: 'numeric', minute: '2-digit' } : {}) }) : '', confidenceOf('date'))}
          {f.paymentMethod ? row('Paid via', [f.paymentMethod, f.app].filter(Boolean).join(' · ')) : null}
          {f.references.length ? row('Reference', f.references[0]) : null}
          {f.balance != null ? row('Balance (ignored)', moneyIn(f.balance, form.currency, currencyCode)) : null}
        </View>

        {form.type ? (
          <>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: C.text1 }]}>Category</Text>
              {suggestion && form.category === suggestion.category && !edited.category ? (
                <Text style={[styles.suggestText, { color: C.text2 }]}>{suggestion.source === 'keyword' ? 'Suggested' : 'From your past choices'}</Text>
              ) : null}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 14 }} keyboardShouldPersistTaps="handled">
              {(form.category && !categories.some((c) => c.label === form.category)
                ? [{ icon: 'pricetag', label: form.category, color: C.blue }, ...categories]
                : categories).map((cat) => {
                const sel = form.category === cat.label;
                return (
                  <TouchableOpacity
                    key={cat.label}
                    style={[styles.catChip, { backgroundColor: C.cardInner, borderColor: C.border }, sel && { backgroundColor: `${cat.color}18`, borderColor: `${cat.color}55` }]}
                    onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); update('category', cat.label); }}
                  >
                    <Ionicons name={cat.icon} size={14} color={sel ? cat.color : C.text2} />
                    <Text style={[styles.catText, { color: sel ? cat.color : C.text2 }]}>{cat.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </>
        ) : null}

        {renderDuplicates()}
      </View>
    );
  };

  const renderReview = () => {
    const r = result;
    const f = r.fields;
    const missing = validation.errors;

    return (
      <View>
        {renderStatus()}

        {/* Type */}
        <FieldLabel text="Type" confidence={confidenceOf('type')} C={C} />
        <View style={[styles.segment, { backgroundColor: C.cardInner, borderColor: form.type ? C.border : `${C.expense}70` }]}>
          {['expense', 'income'].map((type) => {
            const tc = type === 'expense' ? C.expense : C.income;
            const tbg = type === 'expense' ? C.expenseBg : C.incomeBg;
            const active = form.type === type;
            return (
              <TouchableOpacity
                key={type}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.segBtn, active && { backgroundColor: tbg, borderColor: `${tc}50`, borderWidth: 1 }]}
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); update('type', type); setEdited((e) => ({ ...e, category: false })); }}
              >
                <Ionicons name={type === 'expense' ? 'arrow-up-circle' : 'arrow-down-circle'} size={17} color={active ? tc : C.text2} />
                <Text style={[styles.segText, { color: active ? tc : C.text2 }]}>{type === 'expense' ? 'Expense' : 'Income'}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Amount */}
        <FieldLabel text="Amount" confidence={confidenceOf('amount')} C={C} />
        {amountChoices.length > 1 && !form.amount && !r.flags.includes('amount_symbol_misread') && !r.flags.includes('amount_format_unclear') && (
          <Text style={[styles.hint, { color: C.text2 }]}>Several amounts were found. Which one was this payment?</Text>
        )}
        {amountChoices.length > 0 && (
          <View style={styles.chipRow}>
            {amountChoices.map((o) => {
              const sel = form.amount === String(o.value) && (!o.currency || form.currency === o.currency);
              return (
                <TouchableOpacity
                  key={`${o.value}|${o.currency || (o.dollar ? '$' : '')}`}
                  style={[styles.chip, { backgroundColor: C.cardInner, borderColor: C.border }, sel && { backgroundColor: C.accentBg, borderColor: C.accentBorder }]}
                  onPress={() => {
                    // Choosing an amount also chooses the currency it was written in.
                    setForm((cur) => ({ ...cur, amount: String(o.value), currency: o.currency || cur.currency }));
                    setEdited((e) => ({ ...e, amount: true, ...(o.currency ? { currency: true } : {}) }));
                  }}
                >
                  <Text style={[styles.chipText, { color: sel ? C.accent : C.text2 }]}>{moneyIn(o.value, o.currency || (o.dollar ? '$' : null), shownCurrency)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
        <View style={[styles.amountWrap, { backgroundColor: C.cardInner, borderColor: fieldBorder(confidenceOf('amount'), C) }]}>
          <Text style={[styles.currencySign, { color: typeColor }]}>{form.currency ? getCurrencyInfo(form.currency).symbol : form.currencyRequired ? '$' : currencySymbol}</Text>
          <TextInput
            style={[styles.amountInput, { color: C.text1 }]}
            placeholder="0.00"
            placeholderTextColor={C.text3}
            keyboardType="decimal-pad"
            value={form.amount}
            onChangeText={(v) => update('amount', v)}
            accessibilityLabel="Amount"
          />
        </View>
        {f.balance != null && (
          <Text style={[styles.hint, { color: C.text2 }]}>
            Account balance in the message ({moneyIn(f.balance, form.currency, currencyCode)}) was not used as the amount.
          </Text>
        )}

        {/* Currency */}
        <FieldLabel text="Currency" confidence={confidenceOf('currency')} C={C} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
          {currencyChoices.map((code) => {
            const sel = form.currency === code;
            return (
              <TouchableOpacity
                key={code}
                accessibilityRole="button"
                accessibilityState={{ selected: sel }}
                accessibilityLabel={`${getCurrencyInfo(code).name}${sel ? ', selected' : ''}`}
                style={[styles.chip, { backgroundColor: C.cardInner, borderColor: form.currencyRequired && !form.currency ? `${C.expense}70` : C.border }, sel && { backgroundColor: C.accentBg, borderColor: C.accentBorder }]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  // Tapping the chosen currency again clears it, unless one is required.
                  update('currency', sel && !form.currencyRequired ? null : code);
                }}
              >
                <Text style={[styles.chipText, { color: sel ? C.accent : C.text2 }]}>{getCurrencyInfo(code).symbol} {code}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        <Text style={[styles.hint, { color: form.currency && form.currency !== currencyCode ? C.amber : C.text2 }]}>
          {form.currencyRequired && !form.currency
            ? 'Choose the currency this payment was made in.'
            : form.currency && form.currency !== currencyCode
              ? `Your wallet shows amounts in ${currencyCode}. This amount is saved as written, not converted, and marked ${form.currency}.`
              : form.currency
                ? 'Amounts are saved as written. Thunder Wallet does not convert currencies.'
                : `No currency was shown, so this is saved like a manual entry in your wallet's currency (${currencyCode}).`}
        </Text>

        {/* Merchant */}
        <FieldLabel text={form.type === 'income' ? 'Received from' : 'Paid to'} confidence={confidenceOf('merchant')} C={C} />
        <TextInput
          style={[styles.input, { backgroundColor: C.cardInner, borderColor: fieldBorder(confidenceOf('merchant'), C), color: C.text1 }]}
          placeholder="Merchant or person (optional)"
          placeholderTextColor={C.text3}
          value={form.merchant}
          onChangeText={(v) => {
            setForm((cur) => ({ ...cur, merchant: v, note: edited.note ? cur.note : v }));
            setEdited((e) => ({ ...e, merchant: true }));
          }}
        />

        {/* Date */}
        <FieldLabel text="Date" confidence={confidenceOf('date')} C={C} />
        <View style={styles.dateRow}>
          <TextInput
            style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: C.cardInner, borderColor: fieldBorder(confidenceOf('date'), C), color: C.text1 }]}
            placeholder="DD/MM/YYYY"
            placeholderTextColor={C.text3}
            keyboardType="number-pad"
            value={form.dateText}
            onChangeText={(t) => {
              const iso = fromDateText(t, form.date);
              setForm((cur) => ({ ...cur, dateText: t, date: iso }));
              setEdited((e) => ({ ...e, date: true }));
            }}
          />
          <TouchableOpacity
            style={[styles.chip, { backgroundColor: C.cardInner, borderColor: C.border, minHeight: 48 }]}
            onPress={() => {
              const now = new Date();
              setForm((cur) => ({ ...cur, date: now.toISOString(), dateText: toDateText(now.toISOString()) }));
              setEdited((e) => ({ ...e, date: true }));
            }}
          >
            <Text style={[styles.chipText, { color: C.text2 }]}>Today</Text>
          </TouchableOpacity>
        </View>
        {!form.date && (
          <Text style={[styles.hint, { color: C.expense }]}>{form.dateText ? 'Enter a real date as DD/MM/YYYY.' : 'No date was found. Enter the date of the payment.'}</Text>
        )}
        <View style={{ height: 14 }} />

        {/* Category */}
        <View style={styles.labelRow}>
          <Text style={[styles.label, { color: C.text1 }]}>Category</Text>
          {suggestion && form.category === suggestion.category && !edited.category ? (
            <Text style={[styles.suggestText, { color: C.text2 }]}>{suggestion.source === 'keyword' ? 'Suggested' : 'From your past choices'}</Text>
          ) : null}
        </View>
        {!form.type ? (
          <Text style={[styles.hint, { color: C.text2 }]}>Choose Expense or Income first.</Text>
        ) : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 10 }} keyboardShouldPersistTaps="handled">
              {categories.map((cat) => {
                const sel = form.category === cat.label;
                return (
                  <TouchableOpacity
                    key={cat.label}
                    style={[styles.catChip, { backgroundColor: C.cardInner, borderColor: C.border }, sel && { backgroundColor: `${cat.color}18`, borderColor: `${cat.color}55` }]}
                    onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); update('category', cat.label); }}
                  >
                    <Ionicons name={cat.icon} size={14} color={sel ? cat.color : C.text2} />
                    <Text style={[styles.catText, { color: sel ? cat.color : C.text2 }]}>{cat.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TextInput
              style={[styles.input, { backgroundColor: C.cardInner, borderColor: missing.includes(FORM_ERROR.CATEGORY) ? `${C.amber}70` : C.border, color: C.text1 }]}
              placeholder="Custom category"
              placeholderTextColor={C.text3}
              value={form.category}
              onChangeText={(v) => update('category', v)}
            />
          </>
        )}

        {/* Note */}
        <Text style={[styles.label, { color: C.text1 }]}>
          Note <Text style={{ color: C.text3, fontSize: 11, fontFamily: 'DMSans_500Medium', textTransform: 'none' }}>(optional)</Text>
        </Text>
        <TextInput
          style={[styles.input, { backgroundColor: C.cardInner, borderColor: C.border, color: C.text1 }]}
          placeholder="What was this for?"
          placeholderTextColor={C.text3}
          value={form.note}
          onChangeText={(v) => update('note', v)}
        />

        {/* Read-only details */}
        {(f.references.length > 0 || f.paymentMethod || f.account) && (
          <View style={[styles.details, { backgroundColor: C.cardInner, borderColor: C.border }]}>
            {f.paymentMethod ? <DetailRow C={C} label="Paid via" value={[f.paymentMethod, f.app].filter(Boolean).join(' · ')} /> : null}
            {f.account ? <DetailRow C={C} label="Account" value={`•••• ${f.account}`} /> : null}
            {f.references.length ? <DetailRow C={C} label="Reference" value={f.references[0]} /> : null}
          </View>
        )}

        {renderDuplicates()}

        <TouchableOpacity onPress={() => setShowText((s) => !s)} style={styles.showText} accessibilityRole="button">
          <Ionicons name={showText ? 'chevron-up' : 'chevron-down'} size={14} color={C.text2} />
          <Text style={[styles.showTextLabel, { color: C.text2 }]}>{showText ? 'Hide' : 'Show'} the text that was read</Text>
        </TouchableOpacity>
        {showText && (
          <>
            <Text selectable style={[styles.rawText, { color: C.text2, backgroundColor: C.cardInner, borderColor: C.border }]}>{r.text}</Text>
            {evidenceLines(r).map((line) => (
              <Text key={line} selectable style={[styles.hint, { color: C.text3 }]}>{line}</Text>
            ))}
          </>
        )}
      </View>
    );
  };

  const missingLabel = () => {
    const e = validation.errors;
    if (e.includes(FORM_ERROR.TYPE)) return 'Choose Expense or Income';
    if (e.includes(FORM_ERROR.AMOUNT)) return 'Enter the amount';
    if (e.includes(FORM_ERROR.CURRENCY)) return 'Choose the currency';
    if (e.includes(FORM_ERROR.DATE)) return 'Enter the date';
    if (e.includes(FORM_ERROR.CATEGORY)) return 'Choose a category';
    return null;
  };

  const titles = {
    choose: ['Smart capture', 'Add from a payment'],
    paste: ['Smart capture', 'Paste bank message'],
    reading: ['Smart capture', 'Reading'],
    notice: ['Smart capture', 'Nothing to save'],
    confirm: [initialShare ? 'Shared with Thunder Wallet' : 'Smart capture', 'Confirm transaction'],
    review: ['Edit', 'Check and save'],
  };
  const [eyebrow, title] = titles[step];
  const blocker = step === 'review' || step === 'confirm' ? missingLabel() : null;

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.container}>
        <Pressable style={styles.backdrop} onPress={close} />
        <View style={[styles.sheet, { backgroundColor: C.card, borderTopColor: C.border }]}>
          <View style={[styles.handle, { backgroundColor: C.border }]} />
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrow, { color: C.text3 }]}>{eyebrow}</Text>
              <Text style={[styles.modalTitle, { color: C.text1 }]}>{title}</Text>
            </View>
            <TouchableOpacity accessibilityLabel="Close" style={[styles.closeBtn, { backgroundColor: C.cardInner, borderColor: C.border }]} onPress={close}>
              <Ionicons name="close" size={19} color={C.text2} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {step === 'choose' && renderChoose()}
            {step === 'paste' && renderPaste()}
            {step === 'reading' && renderReading()}
            {step === 'notice' && renderNotice()}
            {step === 'confirm' && result && renderConfirm()}
            {step === 'review' && result && renderReview()}
          </ScrollView>

          {step === 'confirm' && (
            <View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={blocker ? `Add unavailable: ${blocker}` : `Add ${form.type}`}
                accessibilityState={{ disabled: !!blocker || saving }}
                disabled={!!blocker || saving}
                style={[styles.saveBtn, { backgroundColor: blocker ? C.cardInner : typeColor, shadowColor: blocker ? 'transparent' : typeColor }]}
                onPress={save}
              >
                {saving ? <ActivityIndicator color={form.type === 'income' ? '#000' : '#fff'} /> : (
                  <>
                    <Ionicons name={blocker ? 'alert-circle' : 'add-circle'} size={21} color={blocker ? C.text2 : form.type === 'income' ? '#000' : '#fff'} />
                    <Text style={[styles.saveBtnText, { color: blocker ? C.text2 : form.type === 'income' ? '#000' : '#fff' }]}>
                      {blocker ? (validation.errors.length === 1 && validation.errors[0] === FORM_ERROR.CATEGORY ? `${blocker} above` : `${blocker} — tap Edit`) : `Add ${form.type === 'income' ? 'income' : 'expense'}`}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
              <View style={styles.actionRow}>
                <TouchableOpacity accessibilityRole="button" style={[styles.actionBtn, { borderColor: C.border, backgroundColor: C.cardInner }]} onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setStep('review'); }}>
                  <Ionicons name="create" size={17} color={C.text1} />
                  <Text style={[styles.actionText, { color: C.text1 }]}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" style={[styles.actionBtn, { borderColor: C.border, backgroundColor: C.cardInner }]} onPress={close}>
                  <Ionicons name="close-circle" size={17} color={C.text2} />
                  <Text style={[styles.actionText, { color: C.text2 }]}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {step === 'review' && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: !!blocker || saving }}
              disabled={!!blocker || saving}
              style={[styles.saveBtn, { backgroundColor: blocker ? C.cardInner : typeColor, shadowColor: blocker ? 'transparent' : typeColor }]}
              onPress={save}
            >
              {saving ? <ActivityIndicator color={form.type === 'income' ? '#000' : '#fff'} /> : (
                <>
                  <Ionicons name={blocker ? 'alert-circle' : 'checkmark-circle'} size={21} color={blocker ? C.text2 : form.type === 'income' ? '#000' : '#fff'} />
                  <Text style={[styles.saveBtnText, { color: blocker ? C.text2 : form.type === 'income' ? '#000' : '#fff' }]}>
                    {blocker || `Save ${form.type === 'income' ? 'income' : 'expense'}`}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function OptionTile({ C, icon, title, subtitle, onPress, disabled }) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.tile, { backgroundColor: C.cardInner, borderColor: C.border, opacity: disabled ? 0.5 : 1 }]}
    >
      <View style={[styles.tileIcon, { backgroundColor: C.accentBg }]}>
        <Ionicons name={icon} size={22} color={C.text1} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.tileTitle, { color: C.text1 }]}>{title}</Text>
        <Text style={[styles.tileSub, { color: C.text2 }]}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.text3} />
    </TouchableOpacity>
  );
}

function PrimaryButton({ C, label, icon, onPress, disabled, color, textColor }) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.primaryBtn, { backgroundColor: disabled ? C.cardInner : color }]}
    >
      <Ionicons name={icon} size={18} color={disabled ? C.text3 : textColor} />
      <Text style={[styles.primaryText, { color: disabled ? C.text3 : textColor }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function TextButton({ C, label, onPress }) {
  return (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} style={styles.textBtn}>
      <Text style={[styles.textBtnLabel, { color: C.text2 }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function DetailRow({ C, label, value }) {
  return (
    <View style={styles.detailRow}>
      <Text style={[styles.detailLabel, { color: C.text3 }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: C.text2 }]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.72)' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, maxHeight: '93%', padding: 20, paddingBottom: 34 },
  handle: { alignSelf: 'center', borderRadius: 3, height: 4, marginBottom: 16, width: 40 },
  modalHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
  eyebrow: { fontSize: 10, fontFamily: 'DMSans_800ExtraBold', letterSpacing: 1.2, textTransform: 'uppercase' },
  modalTitle: { fontSize: 24, fontFamily: 'DMSans_900Black', marginTop: 2 },
  closeBtn: { alignItems: 'center', borderRadius: 20, borderWidth: 1, height: 40, justifyContent: 'center', width: 40 },

  tile: { alignItems: 'center', borderRadius: 16, borderWidth: 1, flexDirection: 'row', gap: 14, marginBottom: 10, minHeight: 72, paddingHorizontal: 14, paddingVertical: 14 },
  tileIcon: { alignItems: 'center', borderRadius: 12, height: 44, justifyContent: 'center', width: 44 },
  tileTitle: { fontSize: 16, fontFamily: 'DMSans_800ExtraBold' },
  tileSub: { fontSize: 13, fontFamily: 'DMSans_500Medium', marginTop: 2 },
  privacy: { alignItems: 'flex-start', borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 10, marginTop: 6, padding: 12 },
  privacyText: { flex: 1, fontSize: 12.5, fontFamily: 'DMSans_500Medium', lineHeight: 18 },

  reading: { alignItems: 'center', paddingVertical: 48 },
  readingTitle: { fontSize: 16, fontFamily: 'DMSans_800ExtraBold', marginTop: 16 },
  readingBody: { fontSize: 13, fontFamily: 'DMSans_500Medium', marginTop: 4 },

  noticeCard: { borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 12, marginBottom: 16, padding: 14 },
  noticeTitle: { fontSize: 15, fontFamily: 'DMSans_800ExtraBold' },
  noticeBody: { fontSize: 13, fontFamily: 'DMSans_500Medium', lineHeight: 19, marginTop: 3 },

  banner: { alignItems: 'flex-start', borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 10, marginBottom: 12, padding: 12 },
  bannerTitle: { fontSize: 14, fontFamily: 'DMSans_800ExtraBold' },
  bannerBody: { fontSize: 12.5, fontFamily: 'DMSans_500Medium', marginTop: 2 },
  flag: { alignItems: 'flex-start', borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 8, marginBottom: 10, padding: 10 },
  flagText: { flex: 1, fontSize: 12.5, fontFamily: 'DMSans_500Medium', lineHeight: 18 },

  labelRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8, marginTop: 4 },
  label: { fontSize: 12, fontFamily: 'DMSans_800ExtraBold', letterSpacing: 0.6, marginBottom: 8, textTransform: 'uppercase' },
  badge: { alignItems: 'center', borderRadius: 10, flexDirection: 'row', gap: 4, marginBottom: 8, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontFamily: 'DMSans_800ExtraBold' },
  suggestText: { fontSize: 11, fontFamily: 'DMSans_700Bold', marginBottom: 8 },
  hint: { fontSize: 12, fontFamily: 'DMSans_500Medium', lineHeight: 17, marginBottom: 10, marginTop: -4 },

  segment: { borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 6, marginBottom: 16, padding: 5 },
  segBtn: { alignItems: 'center', borderRadius: 10, flex: 1, flexDirection: 'row', gap: 6, justifyContent: 'center', minHeight: 44 },
  segText: { fontSize: 14, fontFamily: 'DMSans_800ExtraBold' },

  input: { borderRadius: 12, borderWidth: 1, fontSize: 15, marginBottom: 16, minHeight: 48, paddingHorizontal: 14, paddingVertical: 12 },
  pasteInput: { minHeight: 150, textAlignVertical: 'top' },
  amountWrap: { alignItems: 'center', borderRadius: 14, borderWidth: 2, flexDirection: 'row', marginBottom: 12, minHeight: 60, paddingHorizontal: 16 },
  currencySign: { fontSize: 22, fontFamily: 'DMSans_900Black', marginRight: 8 },
  amountInput: { flex: 1, fontSize: 28, fontFamily: 'DMSans_900Black', letterSpacing: -0.5 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: { alignItems: 'center', borderRadius: 20, borderWidth: 1, justifyContent: 'center', minHeight: 36, paddingHorizontal: 14 },
  chipText: { fontSize: 13, fontFamily: 'DMSans_800ExtraBold' },
  dateRow: { alignItems: 'center', flexDirection: 'row', gap: 8, marginBottom: 6 },
  catChip: { alignItems: 'center', borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingVertical: 9 },
  catText: { fontSize: 13, fontFamily: 'DMSans_700Bold' },

  details: { borderRadius: 12, borderWidth: 1, marginBottom: 14, paddingHorizontal: 12, paddingVertical: 6 },
  detailRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 6 },
  detailLabel: { fontSize: 12, fontFamily: 'DMSans_700Bold' },
  detailValue: { flexShrink: 1, fontSize: 13, fontFamily: 'DMSans_700Bold' },

  dupCard: { borderRadius: 14, borderWidth: 1, marginBottom: 14, padding: 12 },
  dupTitle: { fontSize: 14, fontFamily: 'DMSans_800ExtraBold' },
  dupLine: { fontSize: 13, fontFamily: 'DMSans_600SemiBold', lineHeight: 19 },
  dupHint: { fontSize: 12, fontFamily: 'DMSans_500Medium', marginTop: 6 },

  showText: { alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: 40 },
  showTextLabel: { fontSize: 13, fontFamily: 'DMSans_700Bold' },
  rawText: { borderRadius: 12, borderWidth: 1, fontFamily: Platform.OS === 'android' ? 'monospace' : 'Menlo', fontSize: 12, lineHeight: 17, marginBottom: 8, padding: 12 },

  primaryBtn: { alignItems: 'center', borderRadius: 14, flexDirection: 'row', gap: 8, justifyContent: 'center', marginTop: 4, minHeight: 52 },
  primaryText: { fontSize: 15, fontFamily: 'DMSans_900Black' },
  textBtn: { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  textBtnLabel: { fontSize: 14, fontFamily: 'DMSans_700Bold' },
  saveBtn: { alignItems: 'center', borderRadius: 14, elevation: 6, flexDirection: 'row', gap: 8, justifyContent: 'center', marginTop: 8, minHeight: 56, shadowOffset: { height: 8, width: 0 }, shadowOpacity: 0.35, shadowRadius: 16 },
  saveBtnText: { fontSize: 16, fontFamily: 'DMSans_900Black', letterSpacing: 0.3 },

  sumCard: { borderRadius: 16, borderWidth: 1, marginBottom: 16, paddingHorizontal: 14, paddingVertical: 12 },
  sumHero: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  sumType: { fontSize: 13, fontFamily: 'DMSans_800ExtraBold', letterSpacing: 0.6, marginBottom: 6, textTransform: 'uppercase' },
  sumAmount: { flexShrink: 1, fontSize: 32, fontFamily: 'DMSans_900Black', letterSpacing: -0.5, marginBottom: 8 },
  sumRow: { borderTopColor: 'rgba(127,127,127,0.15)', borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 12, justifyContent: 'space-between', paddingVertical: 9 },
  sumLabel: { fontSize: 12, fontFamily: 'DMSans_700Bold', paddingTop: 2, width: 96 },
  sumValueWrap: { alignItems: 'flex-end', flex: 1, gap: 4 },
  sumValue: { fontSize: 14, fontFamily: 'DMSans_700Bold', textAlign: 'right' },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  actionBtn: { alignItems: 'center', borderRadius: 14, borderWidth: 1, flex: 1, flexDirection: 'row', gap: 6, justifyContent: 'center', minHeight: 48 },
  actionText: { fontSize: 15, fontFamily: 'DMSans_800ExtraBold' },
});
