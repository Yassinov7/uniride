export function confirmationTime(value) {
    if (typeof value !== 'string' || !/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return null;
    const time = Date.parse(value);
    return Number.isFinite(time) ? time : null;
}

export function confirmationLabel(value) {
    const time = confirmationTime(value);
    if (time === null) return 'وقت التأكيد غير متوفر';
    return new Intl.DateTimeFormat('ar-SY-u-nu-latn', { hour12: true, 
        timeZone: 'Asia/Damascus', year: 'numeric', month: 'short', day: 'numeric',
        hour: 'numeric', minute: '2-digit', second: '2-digit',
    }).format(new Date(time));
}

// Each student belongs to exactly one current operational list.
// Assigned means linked to a return ride, not proof the bus has arrived.
export function returnBoardStatus(student) {
    if (student.assigned) return 'assigned';
    if (student.excluded) return 'excluded';
    return student.ready ? 'confirmed' : 'campus';
}

export function filterReturnBoard(students, { status = 'all', university = '', q = '' } = {}) {
    const query = q.trim().toLocaleLowerCase('ar');
    return students.filter(student =>
        (!university || student.profiles?.university_id === university) &&
        (!query || student.profiles?.full_name?.toLocaleLowerCase('ar').includes(query)) &&
        (status === 'all' || returnBoardStatus(student) === status)
    ).sort((a, b) => {
        // The confirmation queue always runs oldest first, including across
        // different UTC offsets. Unknown historical times follow known ones.
        if (status === 'all') {
            const rank = student => ({ confirmed: 0, campus: 1, assigned: 2, excluded: 3 })[returnBoardStatus(student)];
            const order = rank(a) - rank(b);
            if (order) return order;
        }
        if (a.ready && b.ready) {
            const first = confirmationTime(a.confirmed_at);
            const second = confirmationTime(b.confirmed_at);
            if (first === null && second !== null) return 1;
            if (first !== null && second === null) return -1;
            if (first !== null && second !== null && first !== second) return first - second;
        }
        if (a.ready && b.ready) return String(a.student_id).localeCompare(String(b.student_id));
        return (a.profiles?.full_name || '').localeCompare(b.profiles?.full_name || '', 'ar') ||
            String(a.student_id).localeCompare(String(b.student_id));
    });
}
