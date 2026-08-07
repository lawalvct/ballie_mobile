import { useQuery } from '@tanstack/react-query';
import type { ComponentProps } from 'react';

import { CompanyLogo } from '@/components/company/CompanyLogo';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { getCompanyLogoUrl } from '@/sync/service';

type Props = Omit<ComponentProps<typeof CompanyLogo>, 'name' | 'logoUrl'>;

export function ConnectedCompanyLogo(props: Props) {
  const session = useAuthStore((state) => state.session);
  const cachedLogoUrl = useSyncStore((state) => state.bootstrap?.tenant.logo_url);
  const tenantSlug = session?.tenant.slug;
  const branding = useQuery({
    queryKey: ['company-branding-logo', tenantSlug],
    queryFn: () => getCompanyLogoUrl(tenantSlug!),
    enabled: Boolean(tenantSlug),
    retry: 1,
    staleTime: 5 * 60 * 1000,
  });
  const logoUrl = branding.data ?? cachedLogoUrl ?? session?.tenant.logo_url;

  return <CompanyLogo {...props} name={session?.tenant.name} logoUrl={logoUrl} />;
}
