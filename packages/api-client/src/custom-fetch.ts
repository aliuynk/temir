const FALLBACK_BASE_URL = 'http://localhost:4000';

const normalizeBaseUrl = (value: string): string => {
  const trimmed = value.replace(/\/$/, '');
  return trimmed.endsWith('/v1') ? trimmed.slice(0, -3) : trimmed;
};

const resolveBaseUrl = (): string => {
  const publicBaseUrl = normalizeBaseUrl(
    process.env.NEXT_PUBLIC_API_BASE_URL || FALLBACK_BASE_URL,
  );
  const internalBaseUrl = normalizeBaseUrl(
    process.env.API_INTERNAL_BASE_URL || process.env.API_BASE_URL || publicBaseUrl,
  );

  return typeof window === 'undefined' ? internalBaseUrl : publicBaseUrl;
};

const DEFAULT_BASE_URL = resolveBaseUrl();

export const customFetch = async <T>(url: string, options: RequestInit): Promise<T> => {
  const finalUrl = `${DEFAULT_BASE_URL}${url}`;

  const response = await fetch(finalUrl, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  if (!response.ok) {
    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      const json = await response.json();
      // Try to extract a meaningful error message
      const errorMessage = json.message || json.error || json.detail || JSON.stringify(json);
      throw new Error(errorMessage);
    }
    const text = await response.text();
    throw new Error(text || `Request failed with status ${response.status}`);
  }

  const contentType = response.headers.get('content-type');
  let data: unknown;
  if (contentType && contentType.includes('application/json')) {
    data = await response.json();
  } else {
    data = await response.text();
  }

  // Orval expects the response to match the generic T, which includes data, status, headers
  return {
    data,
    status: response.status,
    headers: response.headers,
  } as T;
};

export default customFetch;
