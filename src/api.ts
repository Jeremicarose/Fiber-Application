export class ApiError extends Error {
  constructor(
    message: string,
    public status = 0,
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}
export async function api<T>(path: string, body?: unknown, method = 'POST'): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      credentials: 'same-origin',
      ...(body === undefined ? { signal: AbortSignal.timeout(15000) } : {}),
      ...(body === undefined
        ? {}
        : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    if (body === undefined)
      throw new ApiError('Could not load the workspace. Check the connection and try refreshing.');
    throw new ApiError(
      'Connection lost. The save result is uncertain. Your entries are kept. Check the record or resubmit the same information; it will not create a duplicate.',
    );
  }
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth'))
      window.dispatchEvent(new Event('session-expired'));
    throw new ApiError(
      result.error || 'The request failed. Your entries are kept.',
      response.status,
      result.fields || {},
    );
  }
  return result as T;
}
