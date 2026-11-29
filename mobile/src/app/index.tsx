import { Redirect } from 'expo-router';

// Sin tenant en la URL se va al panel de plataforma, en web y en nativo.
export default function Index() {
  return <Redirect href="/admin" />;
}
