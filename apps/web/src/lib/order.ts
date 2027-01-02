/** The list with the item at `from` moved to `to` (kept within the list). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const end = Math.max(0, Math.min(next.length - 1, to));
  if (from < 0 || from >= next.length || from === end) return next;
  next.splice(end, 0, ...next.splice(from, 1));
  return next;
}
