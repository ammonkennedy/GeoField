import type { NetMeasurement } from './model.ts';

/** Describe the plotted records once, even when both poles and planes are shown. */
export function stereonetExportLabels(items: Pick<NetMeasurement, 'feature'>[]): string[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const type = item.feature.trim() || 'Other';
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  const lines = [`Measurements: ${items.length}`];
  if (!counts.size) return [...lines, 'Structure types: None'];
  lines.push('Structure types:');
  for (const [type, count] of counts) {
    // Keep long custom names within the image; split rather than truncate.
    const words = Array.from(`${type} (n = ${count})`);
    while (words.length) {
      let end = Math.min(65, words.length);
      if (end < words.length) {
        const space = words.slice(0, end).lastIndexOf(' ');
        if (space > 30) end = space;
      }
      lines.push(words.splice(0, end).join('').trim());
      while (words[0] === ' ') words.shift();
    }
  }
  return lines;
}
