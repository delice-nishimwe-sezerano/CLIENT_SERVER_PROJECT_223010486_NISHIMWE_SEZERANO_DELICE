import { supabase } from "./supabase";
import { redirectToLoginAfterUnauthorized } from "./unauthorized";

const API = process.env.NEXT_PUBLIC_API_URL!;

export async function api<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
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

  const body: unknown =
    res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) {
      await redirectToLoginAfterUnauthorized();
    }

    const err = new Error("Request failed") as Error & {
      status: number;
      body: unknown;
    };
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body as T;
}