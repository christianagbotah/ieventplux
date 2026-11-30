/** Neutralize spreadsheet formulas without changing ordinary cell contents. */
export function safeCsvCell(value: unknown): string {
  const raw = value == null ? '' : String(value).replace(/\u0000/g, '')
  const dangerous = /^[\p{White_Space}\p{Cf}\p{Cc}\u034f\u115f\u1160\u17b4\u17b5\u3164\uffa0]*[=+@-]/u.test(raw.normalize('NFKC'))
  const text = dangerous ? "'" + raw : raw
  return '"' + text.replace(/"/g, '""') + '"'
}
