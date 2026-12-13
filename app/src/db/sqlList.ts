/** A SQL `IN (...)` list from a shared constant, so CHECKs never retype the values. */
export const sqlList = (values: readonly string[]) => values.map((v) => `'${v}'`).join(', ');
