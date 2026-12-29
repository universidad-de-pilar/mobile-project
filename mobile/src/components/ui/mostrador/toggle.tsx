import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Colors } from './tokens';
import { webSpaceActivation } from './web-space';

type ToggleProps = {
  value: boolean;
  onValueChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
};

export function Toggle({ value, onValueChange, label, disabled = false }: ToggleProps) {
  const web = Platform.OS === 'web';
  const toggle = () => onValueChange(!value);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      disabled={disabled}
      hitSlop={web ? undefined : { top: 9, bottom: 9 }}
      onPress={toggle}
      {...webSpaceActivation(toggle)}
      style={[styles.hit, web && styles.hitWeb, disabled && styles.disabled]}
    >
      <View style={[styles.track, value ? styles.on : styles.off]}>
        <View style={[styles.thumb, value && styles.thumbOn]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: { width: 44, height: 26, alignItems: 'center', justifyContent: 'center' },
  // En web el área táctil real es 44x44 sin sumar alto al layout: el margen negativo compensa la extensión.
  hitWeb: { height: 44, marginVertical: -9 },
  track: { width: 44, height: 26, borderRadius: 13, padding: 3, justifyContent: 'center' },
  on: { backgroundColor: Colors.success },
  off: { backgroundColor: Colors.border },
  disabled: { opacity: 0.55 },
  thumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: Colors.surface },
  thumbOn: { alignSelf: 'flex-end' },
});
