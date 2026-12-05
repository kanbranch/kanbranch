/**
 * The row an insert or update returned. Inserts always return one; callers that may match
 * nothing should read `rows[0]` themselves.
 */
export function singleRow<Row>(rows: readonly Row[], operation: string): Row {
  const [row] = rows;
  if (row === undefined) {
    throw new Error(`${operation} returned no row.`);
  }
  return row;
}
