// Preserve legacy university/gender/location/time ordering and timed duplicates.
export function goCandidates(records) {
    const sorted = [...records].sort((a, b) => {
        for (const get of [r => r.profiles?.universities?.name || '', r => r.profiles?.gender || '', r => r.profiles?.locations?.name || '', r => r.ride_request_timings?.go_time || '00:00']) {
            const order = get(a).localeCompare(get(b));
            if (order) return order;
        }
        return 0;
    });
    const unique = new Map();
    for (const record of sorted) {
        const existing = unique.get(record.student_id);
        if (!existing || (!existing.ride_request_timings?.go_time && record.ride_request_timings?.go_time)) unique.set(record.student_id, record);
    }
    return [...unique.values()];
}

export function goFareEstimate(students, selected, repeat) {
    const ids = new Set(selected);
    const chosen = students.filter(student => ids.has(student.student_id));
    if (chosen.some(student => student.profiles?.locations?.fare == null || !Number.isFinite(Number(student.profiles.locations.fare)) || Number(student.profiles.locations.fare) < 0)) return null;
    return chosen.reduce((sum, student) => sum + Number(student.profiles.locations.fare), 0) * repeat;
}
