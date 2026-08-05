import { zodResolver } from '@hookform/resolvers/zod';
import { LinearGradient } from 'expo-linear-gradient';
import { Link } from 'expo-router';
import { Building2, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react-native';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { loginSchema, type LoginForm } from '@/features/auth/schema';
import { useAuthStore } from '@/stores/auth-store';
import { colors, radius, shadow } from '@/theme/tokens';

export function LoginScreen() {
  const [showPassword, setShowPassword] = useState(false);
  const { signIn, chooseWorkspace, pendingLogin, error, clearError } = useAuthStore();
  const { control, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' },
  });

  const submit = handleSubmit(async (values) => { clearError(); await signIn(values.email, values.password).catch(() => undefined); });

  return (
    <LinearGradient colors={['#3E2588', '#6D3BF5', '#8A5CF6']} style={styles.background}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <View style={styles.hero}>
          <View style={styles.logo}><Text style={styles.logoMark}>B</Text></View>
          <Text style={styles.brand}>Ballie</Text>
          <Text style={styles.tagline}>Your business, beautifully organised.</Text>
        </View>

        <View style={styles.card}>
          {pendingLogin ? (
            <>
              <Text style={styles.title}>Choose a workspace</Text>
              <Text style={styles.subtitle}>Your email belongs to more than one business.</Text>
              <View style={styles.workspaceList}>
                {pendingLogin.workspaces.map((workspace) => (
                  <Pressable key={workspace.tenant_id} onPress={() => void chooseWorkspace(workspace.tenant_id)} style={styles.workspace}>
                    <View style={styles.workspaceIcon}><Building2 size={20} color={colors.primary} /></View>
                    <View style={styles.workspaceText}>
                      <Text style={styles.workspaceName}>{workspace.tenant_name}</Text>
                      <Text style={styles.workspaceRole}>{workspace.user_role ?? 'Team member'}</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            </>
          ) : (
            <>
              <Text style={styles.title}>Welcome back</Text>
              <Text style={styles.subtitle}>Sign in to continue managing your business.</Text>

              <Text style={styles.label}>Email address</Text>
              <Controller control={control} name="email" render={({ field: { onChange, onBlur, value } }) => (
                <View style={[styles.inputWrap, errors.email && styles.inputError]}>
                  <Mail size={19} color={colors.inkMuted} />
                  <TextInput autoCapitalize="none" autoComplete="email" keyboardType="email-address" onBlur={onBlur} onChangeText={onChange} value={value} placeholder="you@company.com" placeholderTextColor="#9AA1B3" style={styles.input} />
                </View>
              )} />
              {errors.email && <Text style={styles.errorText}>{errors.email.message}</Text>}

              <Text style={styles.label}>Password</Text>
              <Controller control={control} name="password" render={({ field: { onChange, onBlur, value } }) => (
                <View style={[styles.inputWrap, errors.password && styles.inputError]}>
                  <LockKeyhole size={19} color={colors.inkMuted} />
                  <TextInput autoComplete="current-password" secureTextEntry={!showPassword} onBlur={onBlur} onChangeText={onChange} value={value} placeholder="Enter your password" placeholderTextColor="#9AA1B3" style={styles.input} />
                  <Pressable onPress={() => setShowPassword((visible) => !visible)} hitSlop={10}>{showPassword ? <EyeOff size={19} color={colors.inkMuted} /> : <Eye size={19} color={colors.inkMuted} />}</Pressable>
                </View>
              )} />
              {errors.password && <Text style={styles.errorText}>{errors.password.message}</Text>}
              {error && <Text style={styles.apiError}>{error}</Text>}

              <Link href="https://ballie.co/forgot-password" style={styles.forgot}>Forgot password?</Link>
              <Button label="Sign in" loading={isSubmitting} onPress={() => void submit()} />
              <Text style={styles.join}>New to Ballie? <Link href="https://ballie.co/register" style={styles.joinLink}>Start free</Link></Text>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 }, background: { flex: 1 }, hero: { alignItems: 'center', paddingTop: 78, paddingBottom: 34 },
  logo: { width: 58, height: 58, borderRadius: 18, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  logoMark: { color: colors.primary, fontSize: 30, fontWeight: '900' }, brand: { color: colors.white, fontSize: 30, fontWeight: '800' },
  tagline: { color: '#E8DFFF', fontSize: 14, marginTop: 5 },
  card: { flex: 1, backgroundColor: colors.surface, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingHorizontal: 24, paddingTop: 30, ...shadow.card },
  title: { color: colors.ink, fontSize: 26, fontWeight: '800' }, subtitle: { color: colors.inkMuted, fontSize: 14, lineHeight: 21, marginTop: 6, marginBottom: 24 },
  label: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 8, marginTop: 4 },
  inputWrap: { minHeight: 54, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, backgroundColor: '#FBFBFD' },
  inputError: { borderColor: colors.danger }, input: { flex: 1, color: colors.ink, fontSize: 16, paddingVertical: 14 },
  errorText: { color: colors.danger, fontSize: 12, marginTop: 5, marginBottom: 5 }, apiError: { color: colors.danger, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: radius.sm, marginTop: 12 },
  forgot: { color: colors.primary, fontWeight: '700', textAlign: 'right', marginVertical: 18 }, join: { color: colors.inkMuted, textAlign: 'center', marginTop: 20 }, joinLink: { color: colors.primary, fontWeight: '700' },
  workspaceList: { gap: 12 }, workspace: { flexDirection: 'row', alignItems: 'center', padding: 15, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md },
  workspaceIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }, workspaceText: { marginLeft: 12 },
  workspaceName: { color: colors.ink, fontSize: 15, fontWeight: '700' }, workspaceRole: { color: colors.inkMuted, fontSize: 12, marginTop: 3 },
});
