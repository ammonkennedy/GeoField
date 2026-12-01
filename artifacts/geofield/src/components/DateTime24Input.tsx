import { useEffect, useState } from 'react';
import { Input } from './ui/input';
import { spreadsheetDateTime } from '@/lib/spreadsheet-date-time';

/** Explicit HH:mm entry, independent of the phone's 12-hour picker preference. */
export function DateTime24Input({ value = '', onChange, id, className }: { value?: string; onChange: (value: string) => void; id?: string; className?: string }) {
  const { date, time: savedTime } = spreadsheetDateTime(value);
  const [time, setTime] = useState(savedTime);
  useEffect(() => setTime(savedTime), [savedTime]);
  return <div className="flex flex-wrap gap-2">
    <Input id={id} aria-label="Date" type="date" className={className} value={date} onChange={event => onChange(`${event.target.value}${/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) ? `T${time}` : ''}`)} />
    <Input aria-label="Time (24-hour, HH:mm)" type="text" placeholder="HH:mm" title="24-hour time, for example 14:40" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" className={className} value={time} onChange={event => {
      const next = event.target.value;
      setTime(next);
      if (!next) onChange(date);
      else if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(next)) onChange(`${date}T${next}`);
    }} />
  </div>;
}
