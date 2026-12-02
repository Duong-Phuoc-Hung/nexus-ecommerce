/** Short label for display only. Keep the original ID for lookup, navigation and copying. */
export function displayReference(value: string | number | null | undefined): string {
  return String(value ?? '').replace(/\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/gi, (uuid) =>
    uuid.slice(-8).toUpperCase(),
  );
}
