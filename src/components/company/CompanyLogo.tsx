import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { normalizeCompanyLogoUrl } from '@/components/company/company-logo-url';
import { env } from '@/config/env';
import { type ThemeColors } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type Props = {
  name?: string | null;
  logoUrl?: string | null;
  size?: number;
  radius?: number;
  hideFallback?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function CompanyLogo({ name, logoUrl, size = 48, radius = 16, hideFallback = false, style }: Props) {
  const { styles } = useThemedStyles(createStyles);
  const uri = useMemo(() => normalizeCompanyLogoUrl(logoUrl, env.apiUrl), [logoUrl]);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const failed = uri !== null && uri === failedUri;

  useEffect(() => {
    if (__DEV__) console.log('[Company logo] resolved source', { supplied: logoUrl ?? null, resolved: uri });
  }, [logoUrl, uri]);

  if ((!uri || failed) && hideFallback) return null;

  const initial = name?.trim().charAt(0).toUpperCase() || 'C';
  const imageSize = Math.max(24, size - 8);

  return (
    <View style={[styles.container, { width: size, height: size, borderRadius: radius }, style]}>
      {uri && !failed ? (
        <Image
          accessibilityLabel={`${name?.trim() || 'Company'} logo`}
          cachePolicy={__DEV__ ? 'none' : 'memory-disk'}
          contentFit="contain"
          onError={(event) => {
            if (__DEV__) console.warn('[Company logo] image request failed', { uri, error: event.error });
            setFailedUri(uri);
          }}
          onLoad={() => {
            if (__DEV__) console.log('[Company logo] image loaded', { uri });
          }}
          recyclingKey={uri}
          source={uri}
          style={{ width: imageSize, height: imageSize }}
          transition={150}
        />
      ) : <Text style={[styles.initial, { fontSize: Math.max(16, Math.round(size * 0.4)) }]}>{initial}</Text>}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  initial: { color: colors.primary, fontWeight: '900' },
});
