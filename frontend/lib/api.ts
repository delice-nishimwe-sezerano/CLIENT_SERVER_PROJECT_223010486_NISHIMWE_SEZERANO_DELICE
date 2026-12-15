import { supabase } from "./supabase";

const API = process.env.NEXT_PUBLIC_API_URL!;

export async function api(path: string, options: RequestInit = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err: any = new Error("Request failed");
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}