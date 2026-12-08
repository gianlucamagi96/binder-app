/** Unisce classi CSS condizionali, scartando i valori falsy. */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
