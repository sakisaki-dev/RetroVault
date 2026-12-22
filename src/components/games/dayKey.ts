/** The local calendar day as YYYY-MM-DD: the daily seeds of the newer Arcade games turn over at the player's midnight. */
export const dayKey = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** A YYYY-MM-DD string formatted without a zone, so a date never shifts a day. */
export const fmtYmd = (ymd: string, opts: Intl.DateTimeFormatOptions): string => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
};
