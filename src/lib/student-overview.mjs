export function overviewClock(now = new Date()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Damascus', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(now).map(part => [part.type, part.value]));
    const date = `${parts.year}-${parts.month}-${parts.day}`;
    const start = new Date(Date.parse(`${date}T00:00:00Z`) - 29 * 86400000).toISOString().slice(0, 10);
    return { date, start, hour: Number(parts.hour) };
}

// Match the existing student page: today's assignment stays visible until 18:00.
export function overviewRide(records, clock) {
    return records.filter(ride => ride.route_type === 'go' && /^\d{4}-\d{2}-\d{2}$/.test(ride.date || '') &&
        /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?$/.test(ride.time || '') &&
        (ride.date > clock.date || (ride.date === clock.date && clock.hour < 18)))
        .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || String(a.id).localeCompare(String(b.id)))[0] || null;
}

export function overviewBalance(wallet) {
    if (!wallet) return { state: 'missing', amount: null };
    if (wallet.balance == null || String(wallet.balance).trim() === '' || !Number.isFinite(Number(wallet.balance))) return { state: 'invalid', amount: null };
    return { state: 'ready', amount: Number(wallet.balance) };
}
