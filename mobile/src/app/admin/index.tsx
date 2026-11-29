import { Redirect } from 'expo-router';

import { adminHref } from '@/lib/tenant';

// The tabs layout sends signed-out users on to the login.
export default function AdminIndex() {
  return <Redirect href={adminHref('/catalogo')} />;
}
