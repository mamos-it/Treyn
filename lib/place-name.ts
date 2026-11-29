// Feeds often send station names in capitals ("MILANO CENTRALE"). Show them in normal case.
const SMALL = new Set(["di", "de", "del", "della", "delle", "dei", "degli", "da", "in", "sul", "sulla", "al", "alla", "e", "a", "d'", "l'"]);
const KEEP = new Set(["FS", "AV", "RFI", "C.LE", "P.TA", "P.ZA", "S.", "SS."]);

// Italo appends the English name: "Milano Centrale (Milan)", "Napoli Centrale (Naples)".
const ENGLISH_ALIAS = /\s*\((Milan|Naples|Turin|Rome|Florence|Venice|Genoa|Padua|Leghorn|Syracuse|Mantua)\)\s*$/i;

export function placeName(name: string | null | undefined): string {
  if (!name) return name ?? "";
  name = name.replace(ENGLISH_ALIAS, "");
  const letters = name.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (!letters || letters !== letters.toUpperCase()) return name; // already mixed case
  return name.toLowerCase().split(/(\s+|-|\/|\()/).map((word, index) => {
    if (!word.trim() || /^[-/(]$/.test(word)) return word;
    if (KEEP.has(word.toUpperCase())) return word.toUpperCase() === "C.LE" ? "C.le" : word.toUpperCase() === "P.TA" ? "P.ta" : word.toUpperCase() === "P.ZA" ? "P.za" : word.toUpperCase();
    if (index > 0 && SMALL.has(word)) return word;
    return word.replace(/^([a-zà-ÿ])|([.'’][a-zà-ÿ])/g, m => m.toUpperCase());
  }).join("");
}
