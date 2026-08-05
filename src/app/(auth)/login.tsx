import { Redirect } from 'expo-router';

import { LoginScreen } from '@/features/auth/LoginScreen';
import { useAuthStore } from '@/stores/auth-store';

export default function LoginRoute() {
  const status = useAuthStore((state) => state.status);
  if (status === 'signed-in') return <Redirect href="/(tabs)" />;
  return <LoginScreen />;
}
