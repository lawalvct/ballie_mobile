import { zodResolver } from '@hookform/resolvers/zod';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Button } from '@/components/ui/Button';
import { loginSchema, type LoginForm } from '@/features/auth/schema';
import { useAuthStore } from '@/stores/auth-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export function LoginScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const [showPassword, setShowPassword] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const { signIn, error, clearError } = useAuthStore();
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const submit = handleSubmit(async (values) => {
    clearError();
    await signIn(values.email, values.password).catch(() => undefined);
  });

  return (
    <LinearGradient colors={['#3E2588', '#6D3BF5', '#8A5CF6']} style={styles.background}>
      <SafeAreaView style={styles.flex} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scrollContent}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        <View style={styles.hero}>
          <View style={styles.logo}>
            <Image source={require('../../../assets/images/icon.png')} contentFit="contain" style={styles.logoImage} />
          </View>
          <Text style={styles.brand}>Ballie</Text>
          <Text style={styles.tagline}>Your business, beautifully organised.</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.subtitle}>Sign in to continue managing your business.</Text>

          <Text style={styles.label}>Email address</Text>
          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, onBlur, value } }) => (
              <View style={[styles.inputWrap, errors.email && styles.inputError]}>
                <Mail size={19} color={colors.inkMuted} />
                <TextInput
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  onBlur={onBlur}
                  onChangeText={onChange}
                  value={value}
                  placeholder="you@company.com"
                  placeholderTextColor="#9AA1B3"
                  style={styles.input}
                />
              </View>
            )}
          />
          {errors.email && <Text style={styles.errorText}>{errors.email.message}</Text>}

          <Text style={styles.label}>Password</Text>
          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, onBlur, value } }) => (
              <View style={[styles.inputWrap, errors.password && styles.inputError]}>
                <LockKeyhole size={19} color={colors.inkMuted} />
                <TextInput
                  autoComplete="current-password"
                  secureTextEntry={!showPassword}
                  onBlur={onBlur}
                  onChangeText={onChange}
                  onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120)}
                  value={value}
                  placeholder="Enter your password"
                  placeholderTextColor="#9AA1B3"
                  style={styles.input}
                />
                <Pressable onPress={() => setShowPassword((visible) => !visible)} hitSlop={10}>
                  {showPassword ? (
                    <EyeOff size={19} color={colors.inkMuted} />
                  ) : (
                    <Eye size={19} color={colors.inkMuted} />
                  )}
                </Pressable>
              </View>
            )}
          />
          {errors.password && <Text style={styles.errorText}>{errors.password.message}</Text>}
          {error && <Text style={styles.apiError}>{error}</Text>}

          <Link href="https://ballie.co/forgot-password" style={styles.forgot}>
            Forgot password?
          </Link>
          <Button label="Sign in" loading={isSubmitting} onPress={() => void submit()} />
          <Text style={styles.join}>
            New to Ballie?{' '}
            <Link href="https://ballie.co/register" style={styles.joinLink}>
              Start free
            </Link>
          </Text>
        </View>
        </ScrollView>
      </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  flex: { flex: 1 },
  background: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  hero: { alignItems: 'center', paddingTop: 78, paddingBottom: 34 },
  logo: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  logoImage: { width: 46, height: 46 },
  brand: { color: colors.white, fontSize: 30, fontWeight: '800' },
  tagline: { color: '#E8DFFF', fontSize: 14, marginTop: 5 },
  card: {
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 24,
    paddingTop: 30,
    ...shadow.card,
  },
  title: { color: colors.ink, fontSize: 26, fontWeight: '800' },
  subtitle: {
    color: colors.inkMuted,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 6,
    marginBottom: 24,
  },
  label: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 8, marginTop: 4 },
  inputWrap: {
    minHeight: 54,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
  },
  inputError: { borderColor: colors.danger },
  input: { flex: 1, color: colors.ink, fontSize: 16, paddingVertical: 14 },
  errorText: { color: colors.danger, fontSize: 12, marginTop: 5, marginBottom: 5 },
  apiError: {
    color: colors.danger,
    backgroundColor: colors.dangerSoft,
    padding: 10,
    borderRadius: radius.sm,
    marginTop: 12,
  },
  forgot: { color: colors.primary, fontWeight: '700', textAlign: 'right', marginVertical: 18 },
  join: { color: colors.inkMuted, textAlign: 'center', marginTop: 20 },
  joinLink: { color: colors.primary, fontWeight: '700' },
});
