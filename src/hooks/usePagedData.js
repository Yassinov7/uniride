'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiData } from '@/lib/api';
const EMPTY = [];

export default function usePagedData(resource, filters = {}, { enabled = true } = {}) {
    const key = JSON.stringify(filters);
    const [position, setPosition] = useState({ key, page: 0 });
    const page = position.key === key ? position.page : 0;
    useEffect(() => {
        setPosition(previous => previous.key === key ? previous : { key, page: 0 });
    }, [key]);
    const [revision, setRevision] = useState(0);
    const [state, setState] = useState({ data: [], count: 0, pageSize: 50, loading: true, error: '', key: '' });
    const sequence = useRef(0);
    const requestKey = `${resource}:${key}:${page}:${revision}:${enabled}`;
    useEffect(() => {
        if (!enabled) return;
        const controller = new AbortController();
        const id = ++sequence.current;
        // Debounce typing and cancel obsolete requests on filter/page changes.
        const timer = setTimeout(async () => {
            try {
                const result = await apiData(resource, { ...JSON.parse(key), page }, { signal: controller.signal });
                if (id === sequence.current && !controller.signal.aborted) setState({ ...result, loading: false, error: '', key: requestKey });
            } catch (error) {
                if (!controller.signal.aborted && id === sequence.current) setState({ data: [], count: 0, pageSize: 50, loading: false, error: error.message, key: requestKey });
            }
        }, 250);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [resource, key, page, revision, requestKey, enabled]);
    const refresh = useCallback(() => setRevision(r => r + 1), []);
    const setPage = useCallback(value => setPosition({ key, page: Math.max(0, value) }), [key]);
    const current = enabled && state.key === requestKey;
    return { ...state, data: current ? state.data : EMPTY, count: current ? state.count : 0, summary: current ? state.summary : undefined, loading: enabled && (!current || state.loading), error: current ? state.error : '', page, setPage, refresh };
}
