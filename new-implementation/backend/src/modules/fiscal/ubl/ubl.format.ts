/**
 * Number and date formatting for the UBL builders.
 * Anexo 5.2.1: monetary rounding is round-half-to-even. Anexo 11.2: the amounts that feed
 * CUFE/CUDE are TRUNCATED to two decimals (not rounded), no thousands separator.
 */

/** Absorbs binary float noise (999.9999999 -> 1000) before rounding, as the emission layer does. */
const denoise = (n: number): number => Math.round(n * 1e6) / 1e6;

/** Anexo 5.2.1 (NTC 3711): round half to even at `decimals` places. */
export function roundHalfEven(n: number, decimals: number): number {
  const f = 10 ** decimals;
  const scaled = denoise(n) * f;
  const floor = Math.floor(scaled);
  const diff = scaled - floor;
  const r = Math.abs(diff - 0.5) < 1e-9 ? (floor % 2 === 0 ? floor : floor + 1) : Math.round(scaled);
  return r / f;
}

/** Amount as written in the XML: two decimals, point, no separators. */
export const money = (n: number): string => roundHalfEven(n, 2).toFixed(2);

/** Anexo 11.2: two decimals truncated, for CUFE/CUDE inputs. */
export const truncated2 = (n: number): string => (Math.trunc(Math.round(n * 1e6) / 1e4) / 100).toFixed(2);

/** Quantities (anexo FAV04, up to 6 decimals): at least two, trailing zeros beyond that trimmed. */
export function quantity(n: number): string {
  const s = roundHalfEven(n, 6).toFixed(6).replace(/0{1,4}$/, '');
  return s;
}

/** Percent with two decimals, as DIAN's examples (19.00). */
export const percent = (n: number): string => roundHalfEven(n, 2).toFixed(2);

export interface ColombiaStamp {
  date: string;
  time: string;
}

/** Anexo FAD09/FAD10: date and time in Colombian time (UTC-05:00, no DST). */
export function colombiaStamp(now: Date): ColombiaStamp {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Bogota',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:${p.second}-05:00` };
}
