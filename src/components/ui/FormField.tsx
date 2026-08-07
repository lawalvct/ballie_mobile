import { StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type Props = TextInputProps & { label: string; error?: string };

export function FormField({ label, error, multiline, style, ...props }: Props) {
  const { styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor="#9AA1B3"
        style={[styles.input, multiline && styles.multiline, error && styles.errorInput, style]}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        {...props}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  group: { marginBottom: 16 },
  label: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 7 },
  input: { minHeight: 52, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.ink, fontSize: 16 },
  multiline: { minHeight: 100, paddingTop: 14 },
  errorInput: { borderColor: colors.danger },
  error: { color: colors.danger, fontSize: 12, marginTop: 5 },
});
