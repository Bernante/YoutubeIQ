/** CSV with quoted fields; cells starting with = + - @ (also the wide ones of Asian keyboards) get a ' so spreadsheets don't run them as formulas. */
export function toCsv(rows: string[][]): string {
  const cell = (v: string) => '"' + (/^[=+\-@\t\r\n＝＋－＠]/.test(v) ? "'" + v : v).replace(/"/g, '""') + '"';
  // The BOM makes Excel read the file as UTF-8, so tags in other scripts show correctly.
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
