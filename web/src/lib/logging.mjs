// Never attempt to distinguish a free-form transaction description from an error.
const allowed = new Set([
  "Queue unavailable",
  "Maintenance failed",
  "Meter ingestion pending",
  "Watchdog unavailable",
  "Sign-in email failed",
  "LedgerDrop test mail captured (contents redacted)",
]);
export function redact(value) {
  return allowed.has(value) ? value : "[redacted]";
}
export function protectLogs() {
  for (const level of ["error", "warn", "log", "info", "debug", "trace"]) {
    const write = console[level === "trace" ? "error" : level].bind(console);
    console[level] = (value) => write(redact(value));
  }
}
