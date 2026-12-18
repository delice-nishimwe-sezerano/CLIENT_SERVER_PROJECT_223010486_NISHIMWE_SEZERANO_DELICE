import { supabase } from "./supabase";
import { redirectToLoginAfterUnauthorized } from "./unauthorized";

const API = process.env.NEXT_PUBLIC_API_URL!;

export async function fetchWithSessionRefresh(
  url: string,
  options: RequestInit,
  accessToken?: string
): Promise<Response> {
  async function send(token?: string) {
    const headers = new Headers(options.headers);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return fetch(url, { ...options, headers });
  }

  const response = await send(accessToken);
  if (response.status !== 401) return response;

  const { data, error } = await supabase.auth.refreshSession();
  if (error || !data.session) return response;

  return send(data.session.access_token);
}

export async function api<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const { data, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const token = data.session?.access_token;

  const res = await fetchWithSessionRefresh(`${API}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  }, token);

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