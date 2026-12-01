import { localDateTimeValue } from './date-time.ts';

/** Split for spreadsheets only; stored timestamps and capture behavior stay unchanged. */
export function spreadsheetDateTime(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return { date: '', time: '' };
  const text = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return { date: text, time: '' };
  if (/^T\d{2}:\d{2}(?::\d{2})?$/.test(text)) return { date: '', time: text.slice(1, 6) };
  const local = localDateTimeValue(text);
  if (!local) return { date: text, time: '' }; // Preserve unreadable legacy values.
  const [date, time] = local.split('T');
  return { date, time: time.slice(0, 5) };
}

export function combineSpreadsheetDateTime(dateText: string, timeText: string): string {
  if (!dateText && !timeText) return '';
  // Date cells may arrive as local ISO strings from SheetJS.
  const date = dateText.split('T')[0];
  if (!dateText) return combineSpreadsheetDateTime('2000-01-01', timeText).slice(10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Use a date cell or YYYY-MM-DD for Date.');
  const [year, month, day] = date.split('-').map(Number);
  const check = new Date(0);
  check.setUTCFullYear(year, month - 1, day);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) throw new Error('Date is not a valid calendar date.');
  if (!timeText) return date;
  let time = timeText.includes('T') ? timeText.split('T')[1] : timeText;
  // Excel time-only cells can also be a numeric fraction of a day.
  if (/^(?:0(?:\.\d+)?|\.\d+)$/.test(time)) {
    const seconds = Math.round(Number(time) * 86400);
    if (seconds >= 86400) throw new Error('Time must be within one day.');
    time = `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  }
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(time);
  if (!match || +match[1] > 23 || +match[2] > 59 || +(match[3] || 0) > 59) throw new Error('Use 24-hour HH:mm format for Time.');
  return `${date}T${match[1].padStart(2, '0')}:${match[2]}${match[3] ? `:${match[3]}` : ''}`;
}

/** Expand old saved combined columns in place, retaining their visibility/order. */
export function separateDateColumns<T extends { key: string; label: string; enabled: boolean }>(columns: T[]): T[] {
  return columns.flatMap(column => {
    const timeKey = column.key === 'field_collectionDate' ? 'field_collectionTime' : column.key === 'date' ? 'time' : null;
    if (!timeKey) return [column];
    const label = column.key === 'date' ? 'Date' : 'Collection Date';
    const dateColumn = { ...column, label: /date.*time/i.test(column.label) ? label : column.label };
    if (columns.some(item => item.key === timeKey)) return [dateColumn];
    return [dateColumn, { ...column, key: timeKey, label: column.key === 'date' ? 'Time' : 'Collection Time' }];
  });
}
