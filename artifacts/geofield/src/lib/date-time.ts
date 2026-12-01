export function formatDateTime24(value: string | number | Date): string {
  if (typeof value === 'string' && /^T\d{2}:\d{2}/.test(value)) return value.slice(1, 6);
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' });
}
export function localDateTimeValue(value: string): string {
  if (!value) return '';
  if (/^(?:\d{4}-\d{2}-\d{2}|T\d{2}:\d{2}(?::\d{2})?)$/.test(value)) return value;
  // Local wall-clock entries must not be shifted through UTC.
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
