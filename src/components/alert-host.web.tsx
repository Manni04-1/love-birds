import { useSyncExternalStore } from 'react';
import { Modal, Pressable, StyleSheet, View, type AlertButton } from 'react-native';

import { Button, T } from '@/components/ui';
import { alertStore } from '@/lib/alert.web';
import { radius, space, useColors } from '@/lib/theme';

/** Draws the app's pop-ups (Alert.alert) on a computer. Escape or a click outside picks Cancel. */
export function AlertHost() {
  const c = useColors();
  const alert = useSyncExternalStore(alertStore.subscribe, alertStore.current);
  if (!alert) return null;

  const pick = (b: AlertButton) => {
    alertStore.close(alert.id);
    b.onPress?.();
  };
  const dismiss = () => {
    const cancel = alert.buttons.find((b) => b.style === 'cancel') ?? (alert.buttons.length === 1 ? alert.buttons[0] : null);
    if (cancel) return pick(cancel);
    alertStore.close(alert.id);
    alert.onDismiss?.();
  };

  return (
    <Modal key={alert.id} visible transparent animationType="fade" onRequestClose={dismiss}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.4)' }]} onPress={dismiss} accessibilityLabel="Close" />
        <View
          role="alertdialog"
          aria-label={alert.title}
          style={{ width: '100%', maxWidth: 420, backgroundColor: c.page, borderColor: c.line, borderWidth: 1, borderRadius: radius.xl, padding: space.xl, gap: space.md }}>
          <T variant="heading">{alert.title}</T>
          {alert.message ? <T>{alert.message}</T> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space.sm, marginTop: space.sm }}>
            {alert.buttons.map((b, i) => (
              <Button
                key={i}
                title={b.text ?? 'OK'}
                variant={b.style === 'destructive' ? 'danger' : b.style === 'cancel' ? 'outline' : 'primary'}
                onPress={() => pick(b)}
              />
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}
