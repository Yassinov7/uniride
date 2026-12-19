const DAY = 86400000;
export function validRequestDate(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value || '') && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export function shiftRequestDate(value, days) {
    return new Date(Date.parse(`${value}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}
export function requestWeek(value, today) {
    if (!validRequestDate(value) || !validRequestDate(today)) return [];
    const weekday = new Date(`${value}T12:00:00Z`).getUTCDay();
    const friday = shiftRequestDate(value, -((weekday + 2) % 7));
    return Array.from({ length: 7 }, (_, index) => {
        const date = shiftRequestDate(friday, index);
        return { date, available: date > today };
    });
}
export function requestPlanError(dates, today) {
    if (!Array.isArray(dates) || !dates.length || dates.length > 7) return 'اختر يومًا واحدًا على الأقل من الأسبوع.';
    if (dates.some(date => !validRequestDate(date) || date <= today)) return 'يمكن الحجز من الغد فقط. راجع الأيام المختارة.';
    if (new Set(dates).size !== dates.length) return 'توجد أيام مكررة. راجع اختيارك.';
    const ordered = [...dates].sort();
    if (Date.parse(ordered.at(-1)) - Date.parse(ordered[0]) > 6 * DAY) return 'اختر الأيام من أسبوع واحد فقط.';
    return '';
}

export function initialRequestTimings(records) {
    return records.map(record => {
        const saved = Array.isArray(record.ride_request_timings) ? record.ride_request_timings[0] : record.ride_request_timings;
        return { request_id: record.id, date: record.date, go_time: saved?.go_time || '07:00', return_time: saved?.return_time || '14:00' };
    });
}
export function requestTimingsError(records) {
    if (!Array.isArray(records) || !records.length || records.length > 7) return 'لا توجد أيام موافق عليها قابلة لتعديل المواعيد. حدّث الطلبات.';
    const time = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
    return records.some(record => !time.test(record.go_time || '') || !time.test(record.return_time || '')) ? 'أدخل وقت الذهاب والخروج لكل يوم.' : '';
}
