export function dailyGoSheets(rides, date) {
    if (!Array.isArray(rides) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('بيانات التصدير غير صالحة.');
    const selected = rides.filter(ride => ride.date === date && ride.route_type === 'go').sort((a,b) => String(a.time).localeCompare(String(b.time)) || String(a.id).localeCompare(String(b.id)));
    if (!selected.length) return [];
    return [{ name: 'رحلات الذهاب', rows: selected.flatMap((ride, index) => [
        ...(index ? [[], []] : []),
        [`رحلة ذهاب ${index + 1}`, date, String(ride.time || ''), String(ride.buses?.name || '')],
        [], ['الرقم', 'اسم الطالب'],
        ...(ride.ride_students || []).map((link, i) => [i + 1, String(link.profiles?.full_name || 'اسم غير متوفر')]),
    ]) }];
}
