import { ReceiptText } from 'lucide-react-native';

import { ModuleScreen } from '@/features/shared/ModuleScreen';

export default function SalesRoute() {
  return <ModuleScreen title="Sales" subtitle="Invoices, quotations and payments" emptyTitle="Ready for your first sale" emptyText="Create and manage sales documents, even when connectivity is unreliable." action="Create invoice" icon={ReceiptText} />;
}
