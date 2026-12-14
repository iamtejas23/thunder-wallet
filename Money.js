import React, { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { formatMoneyParts, hasFraction, useCurrency } from './CurrencyContext';
import { T } from './Typography';
import { MOTION } from './Tokens';

const easeOut = (t) => 1 - (1 - t) ** 3;

/**
 * An amount with the currency symbol and decimals de-emphasised, so the whole
 * units carry the figure. Tabular numerals keep columns aligned.
 *
 *   <Money value={-1240.5} variant="amount" color={C.expense} signed />
 *
 * variant: a key of T (display, amountLarge, amount). minorColor defaults to the
 * main colour at reduced opacity. `hidden` shows a mask instead of the figure.
 * `animate` counts to new values (instant when the system asks for reduced motion).
 */
export default function Money({
  value,
  variant = 'amount',
  color,
  minorColor,
  signed = false,
  hidden = false,
  animate = false,
  fractionDigits = 'auto',
  compact = false,
  style,
  accessibilityLabel,
}) {
  useCurrency(); // re-render when the currency changes
  const reduceMotion = useReducedMotion();
  const shown = useAnimatedNumber(Number(value) || 0, animate && !reduceMotion);
  const base = T[variant] || T.amount;
  const small = { fontSize: Math.round(base.fontSize * 0.6) };
  const dim = minorColor ? { color: minorColor } : { opacity: 0.55 };

  if (hidden) {
    return (
      <Text style={[base, { color }, style]} accessibilityLabel="Amount hidden">••••••</Text>
    );
  }

  const digits = fractionDigits === 'auto' ? (hasFraction(value) ? 2 : 0) : fractionDigits;
  const p = formatMoneyParts(shown, { maximumFractionDigits: digits, compact });
  const sign = p.sign ? '−' : signed && Number(value) > 0 ? '+' : '';

  return (
    <Text
      style={[base, { color }, style]}
      numberOfLines={1}
      accessibilityLabel={accessibilityLabel}
    >
      {sign ? <Text>{sign}</Text> : null}
      {p.symbolFirst && p.symbol ? <Text style={[small, dim]}>{p.symbol}{p.symbol.length > 1 ? ' ' : ' '}</Text> : null}
      {p.main}
      {p.minor ? <Text style={[small, dim]}>{p.minor}</Text> : null}
      {!p.symbolFirst && p.symbol ? <Text style={[small, dim]}>{' '}{p.symbol}</Text> : null}
    </Text>
  );
}

// Counts from the previous value to the new one over MOTION.number ms.
function useAnimatedNumber(target, enabled) {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  const frame = useRef(null);

  useEffect(() => {
    if (!enabled || from.current === target) {
      from.current = target;
      setShown(target);
      return undefined;
    }
    const start = Date.now();
    const a = from.current;
    const tick = () => {
      const t = Math.min((Date.now() - start) / MOTION.number, 1);
      const v = a + (target - a) * easeOut(t);
      setShown(t === 1 ? target : v);
      if (t < 1) frame.current = requestAnimationFrame(tick);
      else from.current = target;
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
      from.current = target;
    };
  }, [target, enabled]);

  return shown;
}
