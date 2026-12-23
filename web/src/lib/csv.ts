export type Row = Record<string, string>;
export function csv(
  rows: Row[],
  columns = Array.from(new Set(rows.flatMap((r) => Object.keys(r)))),
) {
  const line = (cells: string[]) =>
    cells
      .map((value) => {
        const safe =
          /^[\s]*[=+@-]/.test(value) && !/^-\d+(\.\d+)?$/.test(value)
            ? "'" + value
            : value;
        return '"' + safe.replaceAll('"', '""') + '"';
      })
      .join(",");
  return (
    "\ufeff" +
    [
      line(columns),
      ...rows.map((row) => line(columns.map((k) => row[k] ?? ""))),
    ].join("\r\n") +
    "\r\n"
  );
}
