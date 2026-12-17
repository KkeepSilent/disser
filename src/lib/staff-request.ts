export async function staffRequest(url: string, method = "GET", body?: unknown, adminKey?: string) {
  const response = await fetch(url, { method, cache: "no-store", headers: { "Content-Type": "application/json", ...(adminKey ? { "x-admin-key": adminKey } : {}) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(url.endsWith("/translate") ? 120000 : 20000) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}
