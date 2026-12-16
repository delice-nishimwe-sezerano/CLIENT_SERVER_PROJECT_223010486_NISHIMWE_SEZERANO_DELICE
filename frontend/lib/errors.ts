const SELF_EXPLAINING = ["attendees", "end_time", "start_time", "non_field_errors", "detail"];

export function formatError(error: unknown): string {
  const record =
    typeof error === "object" && error !== null
      ? (error as { status?: unknown; body?: unknown })
      : null;

  if (record?.status === 401) return "Your session expired. Please log in again.";
  if (record?.status === 403) return "You are not allowed to do this.";
  if (record?.status === 404) return "Not found.";
  const body = record?.body;
  if (body && typeof body === "object") {
    return Object.entries(body as Record<string, unknown>)
      .map(([k, v]) => {
        const text = Array.isArray(v) ? v.join(" ") : String(v);
        return SELF_EXPLAINING.includes(k) ? text : `${k}: ${text}`;
      })
      .join(" | ");
  }
  if (error instanceof Error && error.message !== "Request failed") {
    return error.message;
  }
  return "Something went wrong. Is the Django server running?";
}