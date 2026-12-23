'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { driverData } from '@/lib/driver-client';

export function useDriverDashboard() {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const load = useCallback(async signal => {
        try { setError(''); const result = await driverData('driver-dashboard', {}, { signal }); if (!result.data || !Array.isArray(result.data.rides) || !Array.isArray(result.data.transactions)) throw new Error('تعذر قراءة بيانات السائق. حدّث الصفحة.'); if (!signal?.aborted) setData(result.data); }
        catch (failure) { if (!signal?.aborted) setError(failure.message || 'تعذر تحميل بيانات لوحة السائق.'); }
        finally { if (!signal?.aborted) setLoading(false); }
    }, []);
    useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);
    const earned = useMemo(() => new Set((data?.rides || []).filter(ride => ride.completed).map(ride => ride.id)), [data]);
    const pending = useMemo(() => (data?.rides || []).filter(ride => !earned.has(ride.id)), [data, earned]);
    const earnedTotal = useMemo(() => (data?.transactions || []).filter(tx => tx.kind === 'trip_wage').reduce((sum, tx) => sum + Number(tx.amount), 0), [data]);
    return { data, error, loading, load, earned, pending, earnedTotal };
}
