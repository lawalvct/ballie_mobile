import {
  isCalendarDate,
  type StockJournalEntryType,
} from '@/features/inventory/stock-journal-list';

export type StockMovementType = 'in' | 'out';

export type StockJournalLine = {
  productSyncUuid: string;
  name: string;
  movementType: StockMovementType;
  quantity: string;
  rate: string;
  batchNumber: string;
  expiryDate: string;
  remarks: string;
};

export type StockJournalFormValues = {
  entryType: StockJournalEntryType;
  date: string;
  reference: string;
  narration: string;
  fromLocation: string;
  toLocation: string;
  productionBatchNumber: string;
  workOrderNumber: string;
  productionShift: string;
  machineName: string;
  productionStartTime: string;
  productionEndTime: string;
  productionNotes: string;
  lines: StockJournalLine[];
};

export type StockJournalFormErrors = {
  date?: string;
  locations?: string;
  items?: string;
  productionTime?: string;
  lines: Record<number, { quantity?: string; rate?: string; expiryDate?: string }>;
};

export const emptyStockJournalErrors = (): StockJournalFormErrors => ({ lines: {} });

function numberValue(value: string): number {
  return Number(value.replaceAll(',', '').trim());
}

function isClockTime(value: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(value)) return false;
  const [hour, minute] = value.split(':').map(Number);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

function productionTime(time: string): string | null {
  return time.trim() || null;
}

export function movementForEntryType(
  entryType: StockJournalEntryType,
  requested: StockMovementType = 'out',
): StockMovementType {
  if (entryType === 'consumption' || entryType === 'transfer') return 'out';
  return requested;
}

export function normalizeLinesForEntryType(
  lines: StockJournalLine[],
  entryType: StockJournalEntryType,
): StockJournalLine[] {
  return lines.map((line) => ({
    ...line,
    movementType: movementForEntryType(entryType, line.movementType),
  }));
}

export function validateStockJournalForm(values: StockJournalFormValues): StockJournalFormErrors {
  const errors = emptyStockJournalErrors();
  if (!isCalendarDate(values.date)) errors.date = 'Use a valid date in YYYY-MM-DD format.';

  const usesLocations = values.entryType === 'transfer';
  const partiallySelectedProductionLocations =
    values.entryType === 'production' && Boolean(values.fromLocation || values.toLocation);
  if (
    (usesLocations || partiallySelectedProductionLocations) &&
    (!values.fromLocation || !values.toLocation)
  ) {
    errors.locations = 'Choose both the source and destination locations.';
  } else if (
    (usesLocations || partiallySelectedProductionLocations) &&
    values.fromLocation === values.toLocation
  ) {
    errors.locations = 'Source and destination locations must be different.';
  }

  if (!values.lines.length) {
    errors.items = 'Add at least one product.';
  }

  values.lines.forEach((line, index) => {
    const lineErrors: StockJournalFormErrors['lines'][number] = {};
    const quantity = numberValue(line.quantity);
    const rate = numberValue(line.rate);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      lineErrors.quantity = 'Enter a quantity greater than zero.';
    }
    if (!Number.isFinite(rate) || rate < 0) {
      lineErrors.rate = 'Enter a valid rate of zero or more.';
    }
    if (line.expiryDate.trim() && !isCalendarDate(line.expiryDate.trim())) {
      lineErrors.expiryDate = 'Use YYYY-MM-DD.';
    }
    if (Object.keys(lineErrors).length) errors.lines[index] = lineErrors;
  });

  if (values.entryType === 'production' && values.lines.length) {
    const hasConsumption = values.lines.some((line) => line.movementType === 'out');
    const hasOutput = values.lines.some((line) => line.movementType === 'in');
    if (!hasConsumption || !hasOutput) {
      errors.items = 'Production needs at least one raw material and one finished product.';
    }
  }

  if (values.entryType === 'production') {
    for (const time of [values.productionStartTime, values.productionEndTime]) {
      if (time.trim() && !isClockTime(time.trim())) {
        errors.productionTime = 'Production times must use the 24-hour HH:MM format.';
        break;
      }
    }
    if (
      !errors.productionTime &&
      values.productionStartTime &&
      values.productionEndTime &&
      values.productionStartTime > values.productionEndTime
    ) {
      errors.productionTime = 'End time cannot be earlier than start time.';
    }
  }

  return errors;
}

export function hasStockJournalErrors(errors: StockJournalFormErrors): boolean {
  return Boolean(
    errors.date ||
    errors.locations ||
    errors.items ||
    errors.productionTime ||
    Object.keys(errors.lines).length,
  );
}

function optionalText(value: string): string | null {
  return value.trim() || null;
}

export function buildStockJournalPayload(
  values: StockJournalFormValues,
  clientJournalNumber: string,
) {
  const production = values.entryType === 'production';
  const usesLocations = values.entryType === 'transfer' || production;

  return {
    journal_date: values.date,
    entry_type: values.entryType,
    reference_number: optionalText(values.reference),
    narration: optionalText(values.narration),
    client_journal_number: clientJournalNumber,
    from_stock_location_sync_uuid: usesLocations ? optionalText(values.fromLocation) : null,
    to_stock_location_sync_uuid: usesLocations ? optionalText(values.toLocation) : null,
    production_batch_number: production ? optionalText(values.productionBatchNumber) : null,
    work_order_number: production ? optionalText(values.workOrderNumber) : null,
    production_shift: production ? optionalText(values.productionShift) : null,
    machine_name: production ? optionalText(values.machineName) : null,
    production_started_at: production ? productionTime(values.productionStartTime) : null,
    production_ended_at: production ? productionTime(values.productionEndTime) : null,
    production_notes: production ? optionalText(values.productionNotes) : null,
    items: values.lines.map((line) => ({
      product_sync_uuid: line.productSyncUuid,
      movement_type: movementForEntryType(values.entryType, line.movementType),
      quantity: numberValue(line.quantity),
      rate: numberValue(line.rate || '0'),
      batch_number: optionalText(line.batchNumber),
      expiry_date: optionalText(line.expiryDate),
      remarks: optionalText(line.remarks),
    })),
  };
}

export type StockJournalApiRelations = {
  productServerIds: Record<string, number>;
  fromLocationId?: number | null;
  toLocationId?: number | null;
};

export function buildStockJournalApiPayload(
  values: StockJournalFormValues,
  relations: StockJournalApiRelations,
  action: 'save' | 'save_and_post',
) {
  const production = values.entryType === 'production';
  const usesLocations = values.entryType === 'transfer' || production;
  return {
    journal_date: values.date,
    entry_type: values.entryType,
    reference_number: optionalText(values.reference),
    narration: optionalText(values.narration),
    from_stock_location_id: usesLocations ? (relations.fromLocationId ?? null) : null,
    to_stock_location_id: usesLocations ? (relations.toLocationId ?? null) : null,
    production_batch_number: production ? optionalText(values.productionBatchNumber) : null,
    work_order_number: production ? optionalText(values.workOrderNumber) : null,
    production_shift: production ? optionalText(values.productionShift) : null,
    machine_name: production ? optionalText(values.machineName) : null,
    production_started_at: production ? productionTime(values.productionStartTime) : null,
    production_ended_at: production ? productionTime(values.productionEndTime) : null,
    production_notes: production ? optionalText(values.productionNotes) : null,
    action,
    items: values.lines.map((line) => {
      const productId = relations.productServerIds[line.productSyncUuid];
      if (!productId) throw new Error(`${line.name} must sync before this journal can be posted.`);
      return {
        product_id: productId,
        movement_type: movementForEntryType(values.entryType, line.movementType),
        quantity: numberValue(line.quantity),
        rate: numberValue(line.rate || '0'),
        batch_number: optionalText(line.batchNumber),
        expiry_date: optionalText(line.expiryDate),
        remarks: optionalText(line.remarks),
      };
    }),
  };
}

export function timeFromStoredValue(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const match = text.match(/(?:T|\s)(\d{2}:\d{2})/);
  return match?.[1] ?? (/^\d{2}:\d{2}/.test(text) ? text.slice(0, 5) : '');
}
