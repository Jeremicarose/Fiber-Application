export async function api<T>(path: string, body?: unknown, method = 'POST'): Promise<T> {
  const response = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    ...(body === undefined
      ? {}
      : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth'))
      window.dispatchEvent(new Event('session-expired'));
    throw new Error(result.error || 'The request failed. Please try again.');
  }
  return result as T;
}
