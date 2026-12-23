import { alertLabels } from "./alerts";
// The watchdog receives only a server-generated event ID, never a document or error.
export const incidents = [
  "unflagged_critical_error",
  "privacy_failure",
  "purge_failure",
  "api_budget_blocked",
] as const;
export type Incident = (typeof incidents)[number];
export async function dispatchIncident(
  id: string,
  metric: string,
  notify: (key: string, text: string) => Promise<void>,
) {
  if (!incidents.some((code) => code === metric)) return;
  await notify(
    "incident:" + id,
    `SaldoDrop · ${alertLabels().critical} · ${metric.toUpperCase()}`,
  );
}
