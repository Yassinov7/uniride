import { clock12, latinDigits } from './ui-format.mjs';
const one = value => Array.isArray(value) ? value[0] : value;
export const rideStudentHeaders = ['الرقم', 'اسم الطالب', 'المنطقة', 'الجامعة'];
export function rideStudentRows(ride) {
    return (ride.ride_students || []).map((link, index) => {
        const profile = one(link.profiles);
        return [index + 1, latinDigits(profile?.full_name || 'اسم غير متوفر'), latinDigits(one(profile?.locations)?.name || 'غير محددة'), latinDigits(one(profile?.universities)?.name || 'غير محددة')];
    });
}
export function dailyGoSheets(rides, date) {
    if (!Array.isArray(rides) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('بيانات التصدير غير صالحة.');
    const selected = rides.filter(ride => ride.date === date && ride.route_type === 'go').sort((a,b) => String(a.time).localeCompare(String(b.time)) || String(a.id).localeCompare(String(b.id)));
    if (!selected.length) return [];
    return [{ name: 'رحلات الذهاب', rows: selected.flatMap((ride, index) => [
        ...(index ? [[], []] : []),
        [`رحلة ذهاب ${index + 1}`, date, clock12(ride.time), latinDigits(ride.buses?.name || '')],
        [], [...rideStudentHeaders],
        ...rideStudentRows(ride),
    ]) }];
}
