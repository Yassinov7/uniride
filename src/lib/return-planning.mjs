import { validClockTime, stopsError } from './return-rides.mjs';
export const relationOne = value => Array.isArray(value) ? value[0] : value;
export const timeKey = value => validClockTime(value) ? value.length === 5 ? `${value}:00` : value : null;
export function expectedFinish(requests, preference) {
    if (preference) return timeKey(preference.expected_finish);
    const ordered = [...requests].filter(item => ['approved', 'assigned'].includes(item.status)).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '') || b.id.localeCompare(a.id));
    for (const request of ordered) {
        const time = timeKey(relationOne(request.ride_request_timings)?.return_time);
        if (time) return time;
    }
    return null;
}
export function planMemberStatus(member, candidate) {
    if (!candidate?.eligible || !candidate.expected_finish) return 'review';
    if ((member.university_id || null) !== (candidate.university_id || null) || timeKey(member.expected_finish) !== timeKey(candidate.expected_finish)) return 'review';
    if (candidate.assigned) return 'assigned';
    return candidate.ready ? 'ready' : 'expected';
}
export function planError(students, time, stops) {
    if (!validClockTime(time)) return 'حدد وقت انطلاق صالحاً.';
    if (timeKey(time) <= '08:00:00') return 'تأكيد الجاهزية يبدأ الساعة 8 صباحاً؛ اختر انطلاقاً بعد هذا الوقت.';
    const error = stopsError(stops, time);
    if (error) return error;
    if (!students.length) return 'اختر طالباً واحداً على الأقل.';
    const universities = new Set(students.map(item => item.university_id).filter(Boolean));
    if (stops.some(stop => !universities.has(stop.university_id))) return 'أحد مواعيد الجامعات غير مرتبط بالطلاب المختارين.';
    for (const student of students) {
        if (!student.eligible || !timeKey(student.expected_finish)) return 'أحد الطلاب لا يملك حجزاً مؤهلاً أو وقت انتهاء دوام محدداً.';
        const pickup = stops.find(stop => stop.university_id === student.university_id)?.eta || time;
        if (timeKey(pickup) < timeKey(student.expected_finish)) return 'الوصول للجامعة يجب ألا يسبق انتهاء دوام طلابها. أدخل موعد الجامعة أو عدّل الانطلاق.';
    }
    return '';
}
export function planningAcknowledged(action, payload, data) {
    const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
    if (action === 'return-finish-save') return data?.saved === true && data.date === payload.date && !!timeKey(data.expected_finish) && timeKey(data.expected_finish) === timeKey(payload.expected_finish);
    if (action === 'return-plan-save') return data?.saved === true && uuid(data.plan_id) && (!payload.plan_id || data.plan_id === payload.plan_id);
    if (action === 'return-plan-cancel') return data?.cancelled === true && data.plan_id === payload.plan_id;
    if (action === 'return-plan-dispatch') return data?.plan_id === payload.plan_id && uuid(data.ride_id) && data.assigned_count === payload.students.length && Number.isSafeInteger(data.remaining_count) && data.remaining_count >= 0;
    return true;
}
