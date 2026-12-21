// Only account verification gets this adapter. Database writes keep their
// original transport semantics and are never retried automatically here.
export function accountVerificationFetch(baseUrl, fetcher = globalThis.fetch, timeoutMs = 8000) {
    const target = new URL(`${baseUrl.replace(/\/$/, '')}/auth/v1/user`);
    return async (input, options = {}) => {
        const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
        const method = options.method || (input instanceof Request ? input.method : 'GET');
        if (url.origin !== target.origin || url.pathname !== target.pathname || method.toUpperCase() !== 'GET') return fetcher(input, options);
        const controller = new AbortController();
        const signal = options.signal || (input instanceof Request ? input.signal : null);
        const abort = () => controller.abort();
        if (signal?.aborted) abort();
        else signal?.addEventListener('abort', abort, { once: true });
        const timer = setTimeout(abort, timeoutMs);
        try {
            return await fetcher(input, { ...options, signal: controller.signal, cache: 'no-store' });
        } catch {
            // Auth SDK logs raw rejected fetches. A failed HTTP response keeps
            // its normal retryable error path without logging endpoints/tokens.
            return Response.json({ message: 'Account verification temporarily unavailable', code: 'AUTH_SERVICE_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
        } finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', abort);
        }
    };
}
