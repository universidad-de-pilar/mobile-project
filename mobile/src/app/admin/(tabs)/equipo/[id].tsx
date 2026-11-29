import { useLocalSearchParams } from 'expo-router';

import { EmployeeEditor } from '@/components/admin/employee-editor';

export default function EditEmployee() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EmployeeEditor id={id} />;
}
