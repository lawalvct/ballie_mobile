import { useLocalSearchParams } from 'expo-router';

import { DocumentListScreen } from '@/features/documents/DocumentListScreen';
import { InvoiceListScreen } from '@/features/documents/InvoiceListScreen';

export default function DocumentListRoute() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  return kind === 'invoices' ? <InvoiceListScreen /> : <DocumentListScreen />;
}
