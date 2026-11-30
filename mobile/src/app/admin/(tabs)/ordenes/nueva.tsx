import { Redirect } from 'expo-router';

import { NewOrderForm } from '@/components/admin/new-order-form';
import { useSession } from '@/context/SessionContext';
import { adminHref } from '@/lib/tenant';

export default function NewOrder() {
  const { me } = useSession();
  if (!me?.permissions.includes('orders:create')) return <Redirect href={adminHref('/ordenes')} />;
  return <NewOrderForm />;
}
