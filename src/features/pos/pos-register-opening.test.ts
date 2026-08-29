import type { CashRegister } from '@/api/pos';
import {
  availableCashRegisters,
  preferredCashRegisterId,
  validateRegisterOpening,
} from '@/features/pos/pos-register-opening';

function register(id: number, active = false): CashRegister {
  return {
    id,
    name: `Register ${id}`,
    current_balance: 0,
    active_session: active ? { id: 99, user: { id: 7, name: 'Cashier' } } : null,
  };
}

describe('POS register opening', () => {
  it('selects the only available register but never one that is in use', () => {
    const registers = [register(1, true), register(2)];
    expect(availableCashRegisters(registers).map(({ id }) => id)).toEqual([2]);
    expect(preferredCashRegisterId(registers, null)).toBe(2);
  });

  it('preserves a valid user selection when multiple registers are available', () => {
    expect(preferredCashRegisterId([register(1), register(2)], 2)).toBe(2);
    expect(preferredCashRegisterId([register(1), register(2)], null)).toBeNull();
  });

  it('requires an available register and a non-negative opening amount', () => {
    const registers = [register(1), register(2, true)];
    expect(validateRegisterOpening(registers, null, '0')).toBe(
      'Choose an available cash register.',
    );
    expect(validateRegisterOpening(registers, 2, '100')).toBe(
      'The selected register is no longer available.',
    );
    expect(validateRegisterOpening(registers, 1, '-1')).toBe(
      'Opening cash must be zero or a positive amount.',
    );
    expect(validateRegisterOpening(registers, 1, '2,000')).toBe(
      'Opening cash must be zero or a positive amount.',
    );
    expect(validateRegisterOpening(registers, 1, '2000')).toBeNull();
  });
});
