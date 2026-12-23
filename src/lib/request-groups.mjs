export const requestStatuses = {
    cancelled: { label: 'ملغى', style: 'bg-slate-100 text-slate-600' },
    pending: { label: 'قيد المراجعة', style: 'bg-amber-50 text-amber-700' },
    approved: { label: 'مقبول', style: 'bg-emerald-50 text-emerald-700' },
    assigned: { label: 'موزع على رحلة', style: 'bg-blue-50 text-blue-700' },
    rejected: { label: 'مرفوض', style: 'bg-red-50 text-red-700' },
    mixed: { label: 'حالات متعددة', style: 'bg-violet-50 text-violet-700' },
};
export function requestStatus(status) { return requestStatuses[status] || { label: 'حالة غير معروفة', style: 'bg-slate-100 text-slate-600' }; }

export function groupRequests(records) {
    const groups = new Map();
    for (const record of records) {
        const key = `${record.student_id || ''}:${record.group_id || record.id}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(record);
    }
    return [...groups.entries()].map(([key, rows]) => {
        const ordered = [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
        const base = ordered[0];
        const states = [...new Set(ordered.map(row => row.status))];
        const created = rows.map(row => row.created_at).filter(Boolean).sort()[0];
        return { key, group_id: base.group_id, student_id: base.student_id, actionable: Boolean(base.group_id && base.student_id),
            student_name: base.profiles?.full_name || 'طالب بدون اسم', gender: base.profiles?.gender,
            university: base.profiles?.universities?.name || 'جامعة غير محددة', location: base.profiles?.locations?.name || 'منطقة غير محددة',
            created_at: created, days: ordered.map(({ id, date, status, finance }) => ({ id, date, status, ...(finance ? { finance } : {}) })),
            status: states.length === 1 ? states[0] : 'mixed', pendingCount: ordered.filter(row => row.status === 'pending').length };
    }).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '') || a.key.localeCompare(b.key));
}

export function requestRangeError(start, end) {
    const valid = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
    if (!valid(start) || !valid(end)) return 'اختر تاريخ البداية والنهاية لعرض الطلبات.';
    if (start > end) return 'تاريخ البداية يجب أن يسبق تاريخ النهاية.';
    if (Date.parse(end) - Date.parse(start) > 93 * 86400000) return 'اختر فترة لا يتجاوز الفرق بين بدايتها ونهايتها 93 يومًا.';
    return '';
}
