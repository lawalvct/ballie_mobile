import type { ComponentProps } from 'react';

import { FormField } from '@/components/ui/FormField';
import { formatAmountInput, normalizeAmountInput } from '@/utils/amount-input';

type Props = Omit<ComponentProps<typeof FormField>, 'keyboardType' | 'onChangeText' | 'value'> & {
  allowNegative?: boolean;
  onChangeText: (value: string) => void;
  value: string | number | null | undefined;
};

export function AmountField({ allowNegative = false, onChangeText, value, ...props }: Props) {
  return (
    <FormField
      {...props}
      value={formatAmountInput(value, { allowNegative })}
      onChangeText={(input) => onChangeText(normalizeAmountInput(input, { allowNegative }))}
      keyboardType={allowNegative ? 'numbers-and-punctuation' : 'decimal-pad'}
    />
  );
}
