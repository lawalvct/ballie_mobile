import { useLocalSearchParams } from 'expo-router';

import { DocumentComposerScreen } from '@/features/documents/DocumentComposerScreen';
import { InvoiceComposerScreen } from '@/features/documents/InvoiceComposerScreen';

export default function DocumentEditorRoute() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  return kind === 'invoices' ? <InvoiceComposerScreen /> : <DocumentComposerScreen />;
}
