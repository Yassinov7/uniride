export const defaultExperiencePolicy = Object.freeze({ cancellation_days_before: 1, cancellation_cutoff: '18:00', return_open: '08:00', return_close: '18:00', ride_reminder_minutes: 30 });
const minute = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value || '') ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : NaN;
export function experiencePolicyError(value) {
    if (!value || Object.keys(value).length !== Object.keys(defaultExperiencePolicy).length || Object.keys(value).some(key => !(key in defaultExperiencePolicy))) return 'إعدادات غير صالحة.';
    if (!Number.isInteger(value.cancellation_days_before) || value.cancellation_days_before < 0 || value.cancellation_days_before > 7) return 'حدد عدد أيام مهلة الاسترداد بين صفر وسبعة.';
    if (![value.cancellation_cutoff, value.return_open, value.return_close].every(time => Number.isFinite(minute(time)))) return 'أدخل الأوقات بصيغة صحيحة.';
    if (minute(value.return_open) >= minute(value.return_close)) return 'وقت إغلاق تأكيد العودة يجب أن يكون بعد وقت الفتح في اليوم نفسه.';
    if (!Number.isInteger(value.ride_reminder_minutes) || value.ride_reminder_minutes < 1 || value.ride_reminder_minutes > 180) return 'اختر مهلة تذكير بين 1 و180 دقيقة.';
    return '';
}
export const policyMinute = minute;
