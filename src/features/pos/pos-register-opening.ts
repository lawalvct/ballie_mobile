import type { CashRegister } from '@/api/pos';

export const QUICK_OPENING_AMOUNTS = [0, 1_000, 5_000, 10_000] as const;

export function availableCashRegisters(registers: CashRegister[]): CashRegister[] {
  return registers.filter((register) => !register.active_session);
}

export function preferredCashRegisterId(
  registers: CashRegister[],
  selectedId: number | null,
): number | null {
  const available = availableCashRegisters(registers);
  if (selectedId && available.some((register) => register.id === selectedId)) return selectedId;
  return available.length === 1 ? available[0].id : null;
}

export function validateRegisterOpening(
  registers: CashRegister[],
  selectedId: number | null,
  openingBalance: string,
): string | null {
  if (!selectedId) return 'Choose an available cash register.';
  const register = registers.find((item) => item.id === selectedId);
  if (!register || register.active_session) return 'The selected register is no longer available.';
  if (!openingBalance.trim()) return 'Enter the cash currently in the drawer.';
  const amount = Number(openingBalance);
  if (!Number.isFinite(amount) || amount < 0)
    return 'Opening cash must be zero or a positive amount.';
  return null;
}
