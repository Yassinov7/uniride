import { apiData } from './api';

// Cover session lookup and the HTTP read so an interrupted request cannot leave
// these pages permanently in their initial loading state.
export async function driverData(resource, params = {}, { signal } = {}) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    let timer;
    try {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        return await Promise.race([
            apiData(resource, params, { signal: controller.signal }),
            new Promise((_, reject) => {
                timer = setTimeout(() => { reject(new Error('استغرق تحميل بيانات السائقين وقتًا طويلًا. أعد المحاولة.')); controller.abort(); }, 15000);
            }),
        ]);
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
