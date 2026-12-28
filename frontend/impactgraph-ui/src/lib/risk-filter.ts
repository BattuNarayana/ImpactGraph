export function filterPriorities<T extends {priority:string; severity:string}>(
  rows:T[], priority:string, severity:string
) {
  return rows.filter(row=>(!priority || row.priority===priority) && (!severity || row.severity===severity));
}
