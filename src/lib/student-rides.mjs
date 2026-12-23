export function validRideDate(date) {
    return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
}

function validSchedule(ride) {
    return validRideDate(ride?.date) &&
        /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,6})?)?$/.test(ride.time || '');
}

export function rideRangeError(start, end) {
    if ((start && !validRideDate(start)) || (end && !validRideDate(end))) return 'اختر تاريخًا صحيحًا للرحلة.';
    if (start && end && start > end) return 'تاريخ البداية يجب أن يسبق تاريخ النهاية.';
    return '';
}

const historyStates = {
    past: { value: 'past', label: 'موعد سابق', style: 'bg-slate-100 text-slate-600' },
    today: { value: 'today', label: 'اليوم', style: 'bg-blue-50 text-blue-700' },
    future: { value: 'future', label: 'موعد قادم', style: 'bg-emerald-50 text-emerald-700' },
    unknown: { value: 'unknown', label: 'موعد غير مكتمل', style: 'bg-amber-50 text-amber-800' },
};
export function rideHistoryState(ride, today) {
    if (!validSchedule(ride) || !validRideDate(today)) return historyStates.unknown;
    return historyStates[ride.date < today ? 'past' : ride.date > today ? 'future' : 'today'];
}

export function rideTypeLabel(type) {
    return type === 'go' ? 'ذهاب' : type === 'return' ? 'عودة' : 'نوع غير محدد';
}

// Preserve the existing student rule; use the Damascus clock supplied by caller.
export function upcomingGoRides(records, clock) {
    return records.filter(ride => ride?.route_type === 'go' && validSchedule(ride) &&
        (ride.date > clock.date || (ride.date === clock.date && clock.hour < 18)))
        .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || String(a.id).localeCompare(String(b.id)));
}

export function filterUpcomingRides(records, period, today) {
    if (period === 'today') return records.filter(ride => ride.date === today);
    const days = period === 'week' ? 7 : period === 'month' ? 30 : null;
    if (!days) return records;
    const end = new Date(Date.parse(`${today}T12:00:00Z`) + (days - 1) * 86400000).toISOString().slice(0, 10);
    return records.filter(ride => ride.date >= today && ride.date <= end);
}

export function rideDateLabel(date) {
    if (!validRideDate(date)) return 'التاريخ غير متاح';
    return new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
        .format(new Date(`${date}T12:00:00+03:00`));
}

export function rideTimeLabel(ride) {
    if (!validSchedule(ride)) return 'الوقت غير متاح';
    return new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', hour: 'numeric', minute: '2-digit', hour12: true })
        .format(new Date(`${ride.date}T${ride.time}+03:00`));
}
