import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from './ThemeContext';
import { T } from './Typography';
import { HIT, R, S, elevation } from './Tokens';
import PressableScale from './PressableScale';

/**
 * Bottom sheet: scrim, surface, grab handle, title and an optional close button.
 * Uses the platform slide transition; content scrolls inside if it needs to.
 * `background` (e.g. a MeshBackground) is drawn behind the content, clipped to the sheet.
 */
export function Sheet({ visible, onClose, title, subtitle, children, maxHeight = '92%', showClose = true, background = null }) {
  const { C } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal animationType="slide" transparent statusBarTranslucent visible={visible} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: C.scrim }]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <View
          style={[{
            backgroundColor: C.sheet,
            borderColor: C.border,
            borderTopLeftRadius: R.lg,
            borderTopRightRadius: R.lg,
            borderTopWidth: StyleSheet.hairlineWidth,
            maxHeight,
            overflow: background ? 'hidden' : 'visible',
            paddingBottom: Math.max(insets.bottom, S.md) + S.xs,
            paddingHorizontal: S.lg,
            paddingTop: S.xs,
          }, elevation(C, 2)]}
        >
          {background}
          <View style={{ alignSelf: 'center', backgroundColor: C.handle, borderRadius: 2, height: 4, marginBottom: S.xs, width: 36 }} />
          {(title || showClose) && (
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: subtitle ? S.xxs : S.md, minHeight: HIT }}>
              <Text accessibilityRole="header" style={[T.heading, { color: C.text1, flex: 1 }]} numberOfLines={2}>{title}</Text>
              {showClose && (
                <TouchableOpacity
                  onPress={onClose}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  style={{ alignItems: 'center', height: HIT, justifyContent: 'center', marginRight: -S.sm, width: HIT }}
                >
                  <Ionicons name="close" size={22} color={C.text2} />
                </TouchableOpacity>
              )}
            </View>
          )}
          {!!subtitle && <Text style={[T.caption, { color: C.text2, marginBottom: S.md }]}>{subtitle}</Text>}
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Visible label above a control (never placeholder-only).
export function FieldLabel({ children, right }) {
  const { C } = useTheme();
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: S.xs }}>
      <Text style={[T.label, { color: C.text2 }]}>{children}</Text>
      {right}
    </View>
  );
}

// Text input with a hairline border that turns accent while focused.
export function Input({ style, prefix, icon, right, large = false, invalid = false, onFocus, onBlur, ...props }) {
  const { C } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[{
        alignItems: 'center',
        backgroundColor: C.cardInner,
        borderColor: invalid ? C.expense : focused ? C.accent : C.border,
        borderRadius: R.md,
        borderWidth: focused || invalid ? 1 : StyleSheet.hairlineWidth,
        flexDirection: 'row',
        minHeight: large ? 56 : 48,
        paddingHorizontal: S.md,
      }, style]}
    >
      {!!icon && <Ionicons name={icon} size={18} color={C.text3} style={{ marginRight: S.xs }} />}
      {!!prefix && <Text style={[large ? T.amountLarge : T.body, { color: C.text2, marginRight: S.xs }]}>{prefix}</Text>}
      <TextInput
        placeholderTextColor={C.placeholder}
        selectionColor={C.accent}
        cursorColor={C.accent}
        {...props}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        style={[large ? T.amountLarge : T.body, { color: C.text1, flex: 1, paddingVertical: S.sm }]}
      />
      {right}
    </View>
  );
}

/**
 * Buttons. primary: the one main action (gold fill). secondary: surface + hairline.
 * destructive: expense text on a faint tint. All are at least 52pt tall.
 */
export function Button({ label, onPress, variant = 'primary', icon, disabled, loading, style, accessibilityLabel, accessibilityHint }) {
  const { C } = useTheme();
  const look = {
    primary: { bg: C.accentFill, fg: C.onAccent, border: 'transparent' },
    secondary: { bg: C.card, fg: C.text1, border: C.border },
    destructive: { bg: C.expenseBg, fg: C.expense, border: 'transparent' },
  }[variant];
  // Disabled reads as unavailable in every variant: flat surface, secondary text.
  const off = disabled && !loading;
  const bg = off ? C.cardInner : look.bg;
  const fg = off ? C.text2 : look.fg;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={[{
        alignItems: 'center',
        backgroundColor: bg,
        borderColor: look.border,
        borderRadius: R.md,
        borderWidth: variant === 'secondary' ? StyleSheet.hairlineWidth : 0,
        flexDirection: 'row',
        gap: S.xs,
        justifyContent: 'center',
        minHeight: 52,
        paddingHorizontal: S.md,
      }, style]}
    >
      {loading
        ? <ActivityIndicator color={fg} />
        : !!icon && <Ionicons name={icon} size={18} color={fg} />}
      <Text style={[T.bodyStrong, { color: fg, fontSize: 16, flexShrink: 1, textAlign: 'center' }]}>{label}</Text>
    </PressableScale>
  );
}

// Segmented choice (2–4 options). Selected: surface with hairline; others: plain.
export function Segmented({ options, value, onChange }) {
  const { C } = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={{ backgroundColor: C.cardInner, borderRadius: R.md, flexDirection: 'row', padding: S.xxs }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <TouchableOpacity
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            activeOpacity={0.7}
            style={[{
              alignItems: 'center',
              backgroundColor: active ? C.card : 'transparent',
              borderColor: active ? C.border : 'transparent',
              borderRadius: R.md - S.xxs,
              borderWidth: StyleSheet.hairlineWidth,
              flex: 1,
              flexDirection: 'row',
              gap: 6,
              justifyContent: 'center',
              minHeight: HIT,
            }, active && elevation(C)]}
          >
            {!!o.icon && <Ionicons name={o.icon} size={16} color={active ? (o.color || C.text1) : C.text3} />}
            <Text style={[T.bodyStrong, { color: active ? C.text1 : C.text2 }]}>{o.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// Selectable chip (filters, presets). Selected uses the accent tint.
export function Chip({ label, selected, onPress, icon, accessibilityLabel }) {
  const { C } = useTheme();
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={accessibilityLabel || label}
      onPress={onPress}
      activeOpacity={0.7}
      hitSlop={{ top: 4, bottom: 4 }}
      style={{
        alignItems: 'center',
        backgroundColor: selected ? C.accentBg : C.cardInner,
        borderColor: selected ? C.accentBorder : C.border,
        borderRadius: R.sm,
        borderWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        gap: 6,
        minHeight: 36,
        paddingHorizontal: S.sm,
      }}
    >
      {!!icon && <Ionicons name={icon} size={14} color={selected ? C.accent : C.text2} />}
      <Text style={[T.label, { color: selected ? C.accent : C.text1, fontSize: 13 }]}>{label}</Text>
    </TouchableOpacity>
  );
}
