export function damascusClock(now = new Date()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(item => [item.type, item.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, minute: Number(parts.hour) * 60 + Number(parts.minute), now: now.toISOString() };
}
export function returnState({ clock, eligible, confirmed, ride, policy = { return_open: '08:00', return_close: '18:00' } }) {
    if (ride) return { state: 'assigned', canConfirm: false };
    if (confirmed) return { state: 'waiting', canConfirm: false };
    if (!eligible) return { state: 'ineligible', canConfirm: false };
    const minutes = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
    if (clock.minute < minutes(policy.return_open)) return { state: 'early', canConfirm: false };
    if (clock.minute >= minutes(policy.return_close)) return { state: 'closed', canConfirm: false };
    return { state: 'ready', canConfirm: true };
}
export const validClockTime = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value);
export function stopsError(stops, departure) {
    if (!Array.isArray(stops) || stops.length > 100) return 'قائمة مواعيد الجامعات غير صالحة.';
    const seen = new Set();
    let previous = departure ? departure.length === 5 ? `${departure}:00` : departure : '00:00:00';
    for (const stop of stops) {
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(stop?.university_id || '') || seen.has(stop.university_id)) return 'اختر جامعات مختلفة وصالحة.';
        const time = typeof stop.eta === 'string' && stop.eta.length === 5 ? `${stop.eta}:00` : stop.eta;
        if (!validClockTime(stop.eta) || time < previous) return 'المواعيد يجب أن تكون مرتبة، بعد الانطلاق وفي اليوم نفسه.';
        if (typeof stop.note !== 'string' || stop.note.length > 200) return 'ملاحظة الجامعة يجب ألا تتجاوز 200 حرف.';
        previous = time; seen.add(stop.university_id);
    }
    return '';
}
export function buildStops(values) {
    return Object.entries(values).filter(([, value]) => value.eta).map(([university_id, value]) => ({ university_id, eta: value.eta, note: value.note || '' })).sort((a, b) => a.eta.localeCompare(b.eta) || a.university_id.localeCompare(b.university_id));
}
