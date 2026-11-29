import { Redirect } from 'expo-router';

import { useSession } from '@/context/SessionContext';
import { PLATFORM_HOME, adminTabs, isPlatformRoot } from '@/lib/admin-tabs';
import { adminHref } from '@/lib/tenant';

/** Entrada del panel: cada sesión cae en su primera pantalla visible. */
export default function AdminIndex() {
  const { status, me } = useSession();
  if (status === 'loading') return null;
  if (status === 'out') return <Redirect href={adminHref('/login')} />;
  if (status === 'pick') return <Redirect href={adminHref('/tenants')} />;
  const home = isPlatformRoot(me) ? PLATFORM_HOME : (adminTabs(me)[0]?.key ?? PLATFORM_HOME);
  return <Redirect href={adminHref(`/${home}`)} />;
}
