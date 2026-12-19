import { useCallback, useEffect, useState } from "react";

export const SESSION_EXPIRED = "session-expired";

type Method = "GET" | "POST" | "DELETE";

export async function callApi<T = void>(
  method: Method,
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (response.ok) {
    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  if (response.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED));

  // The dev proxy answers without JSON when the backend isn't running
  const error = (await response.json().catch(() => null)) as {
    message?: string;
  } | null;
  throw new Error(error?.message ?? "Can't reach the server. Is it running?");
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Something went wrong";
}

type Result<T> = { path: string; data?: T; error?: string };

// Loads data for a page; pass null to load nothing
export function useApi<T>(path: string | null) {
  const [result, setResult] = useState<Result<T> | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (path === null) return;

    // Ignore a slow response if the user has already moved on
    let current = true;
    callApi<T>("GET", path)
      .then((data) => current && setResult({ path, data }))
      .catch((err) => current && setResult({ path, error: errorMessage(err) }));
    return () => {
      current = false;
    };
  }, [path, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const latest = result?.path === path ? result : null;
  return { data: latest?.data, error: latest?.error, reload };
}