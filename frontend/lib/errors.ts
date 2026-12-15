const SELF_EXPLAINING = ["attendees", "end_time", "start_time", "non_field_errors", "detail"];

export function formatError(e: any): string {
  if (e?.status === 401) return "Your session expired. Please log in again.";
  if (e?.status === 403) return "You are not allowed to do this.";
  if (e?.status === 404) return "Not found.";
  const body = e?.body;
  if (body && typeof body === "object") {
    return Object.entries(body)
      .map(([k, v]) => {
        const text = Array.isArray(v) ? v.join(" ") : String(v);
        return SELF_EXPLAINING.includes(k) ? text : `${k}: ${text}`;
      })
      .join(" | ");
  }
  return "Something went wrong. Is the Django server running?";
}