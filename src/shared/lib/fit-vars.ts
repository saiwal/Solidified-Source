/** --chars and --word: how long a text and its longest word are, for a theme
 *  that sizes type to fill its box in CSS (brutalist's names and prices). */
export function fitVars(text: string): Record<string, string> {
  const len = (s: string) => [...s].length;
  return { "--chars": String(len(text)), "--word": String(Math.max(1, ...text.split(/\s+/).map(len))) };
}
