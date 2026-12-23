export const defaultBookingPolicyDraft = Object.freeze({ charge_event: 'request_approval', link_directions: true, return_charge_event: 'request_approval', recurrence_weeks: 4, allow_cancellation: true, refund_before_cutoff: true, fare_basis: 'daily_total', go_share_percent: null });
export const chargeEvents = [ ['request_submit','عند إرسال الحجز'], ['request_approval','عند موافقة المشرف'], ['ride_assignment','عند التوزيع على رحلة'] ];
export function bookingPolicyError(policy) {
    if (!policy || Array.isArray(policy) || Object.keys(policy).length !== Object.keys(defaultBookingPolicyDraft).length || Object.keys(policy).some(k => !Object.hasOwn(defaultBookingPolicyDraft,k))) return 'إعدادات سياسة الحجز غير صالحة.';
    if (![policy.charge_event,policy.return_charge_event].every(event => chargeEvents.some(([value]) => value === event))) return 'اختر موعد الخصم من الخيارات المتاحة.';
    if (['link_directions','allow_cancellation','refund_before_cutoff'].some(k => typeof policy[k] !== 'boolean')) return 'خيارات السياسة غير صالحة.';
    if (policy.link_directions && policy.return_charge_event !== policy.charge_event) return 'عند ربط الاتجاهين يجب توحيد حدث الخصم.';
    if (policy.fare_basis !== 'daily_total') return 'أجرة المنطقة هي إجمالي أجرة اليوم.';
    if (policy.go_share_percent !== null && (!Number.isInteger(policy.go_share_percent) || policy.go_share_percent < 0 || policy.go_share_percent > 100)) return 'حدد نسبة الذهاب بين 0 و100؛ تكمل العودة باقي الإجمالي.';
    if (!Number.isInteger(policy.recurrence_weeks) || policy.recurrence_weeks < 1 || policy.recurrence_weeks > 4) return 'التكرار بين 1 و4 أسابيع.';
    return '';
}
export function bookingPolicySummary(policy) {
    const label = event => chargeEvents.find(([value]) => value === event)?.[1] || 'غير محدد';
    return ['أجرة المنطقة هي إجمالي اليوم، وليست أجرة كل اتجاه.', policy.go_share_percent === null ? 'توزيع الأجرة غير محدد بعد؛ يختاره المشرف قبل التفعيل، دون افتراض نسبة متساوية.' : 'توزيع أجرة اليوم: ' + policy.go_share_percent + '% للذهاب و' + (100 - policy.go_share_percent) + '% للعودة.', policy.link_directions ? 'خصم ذهاب وإياب اليوم معًا: ' + label(policy.charge_event) : 'خصم الذهاب: ' + label(policy.charge_event) + '؛ خصم العودة: ' + label(policy.return_charge_event), policy.allow_cancellation ? policy.refund_before_cutoff ? 'قبل مهلة المشرف: استرداد المبلغ الفعلي المسموح؛ بعد المهلة: لا استرداد.' : 'الإلغاء متاح دون استرداد.' : 'إلغاء الطالب غير متاح.', 'التكرار حتى ' + policy.recurrence_weeks + ' أسابيع؛ الأجرة مستقلة لكل تاريخ.'];
}
