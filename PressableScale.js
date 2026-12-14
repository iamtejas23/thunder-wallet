import React from 'react';
import { Pressable } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { MOTION } from './Tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Press feedback: a slight scale-down while held (dims instead when the system
 * asks for reduced motion). Drop-in for TouchableOpacity.
 */
export default function PressableScale({ style, onPressIn, onPressOut, disabled, children, scaleTo = 0.98, ...rest }) {
  const reduceMotion = useReducedMotion();
  const pressed = useSharedValue(0);

  const animStyle = useAnimatedStyle(() => (reduceMotion
    ? { opacity: 1 - pressed.value * 0.3 }
    : { transform: [{ scale: 1 - pressed.value * (1 - scaleTo) }] }));

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => { pressed.value = withTiming(1, { duration: MOTION.press }); onPressIn?.(e); }}
      onPressOut={(e) => { pressed.value = withTiming(0, { duration: MOTION.press }); onPressOut?.(e); }}
      style={[style, animStyle, disabled && { opacity: 0.45 }]}
    >
      {children}
    </AnimatedPressable>
  );
}
