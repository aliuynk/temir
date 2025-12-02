const rawBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
const baseUrl = rawBaseUrl.replace(/\/$/, '');
const DEFAULT_BASE_URL = baseUrl.endsWith('/v1') ? baseUrl.slice(0, -3) : baseUrl;

export const customFetch = async <T>(
    url: string,
    options: RequestInit,
): Promise<T> => {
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
