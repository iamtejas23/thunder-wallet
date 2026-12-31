import React from 'react';
import { ScrollView, Text } from 'react-native';
import { useTheme } from './ThemeContext';
import { Button } from './Sheet';
import { S } from './Tokens';
import { T } from './Typography';

function CrashScreen({ onRetry }) {
  const { C } = useTheme();
  return (
    <ScrollView style={{ backgroundColor: C.bg, flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: S.gutter }}>
      <Text accessibilityRole="header" style={[T.title, { color: C.text1 }]}>Something went wrong</Text>
      <Text style={[T.body, { color: C.text2, marginTop: S.xs }]}>
        This screen could not be shown. Your saved data has not been changed. If this keeps happening, close the app and open it again.
      </Text>
      <Button label="Try again" onPress={onRetry} style={{ marginTop: S.xl }} />
    </ScrollView>
  );
}

// Shows a message instead of a blank screen or a crash when a screen fails to
// draw. Nothing about the error is stored or sent anywhere.
export default class ErrorBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <CrashScreen onRetry={() => this.setState({ failed: false })} />;
  }
}
