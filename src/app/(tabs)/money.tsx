import { WalletCards } from 'lucide-react-native';

import { ModuleScreen } from '@/features/shared/ModuleScreen';

export default function MoneyRoute() {
  return <ModuleScreen title="Money" subtitle="Cash, bank and expenses" emptyTitle="Your money at a glance" emptyText="Track money in, money out and account balances from one focused view." action="Record transaction" icon={WalletCards} />;
}
