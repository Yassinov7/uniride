export function validDate(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number(value.slice(0, 4)) >= 1 && Number.isFinite(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
}
export const availableDate = (value, min, max) => validDate(value) && (!validDate(min) || value >= min) && (!validDate(max) || value <= max);
export function calendarInput(value) {
    const text = value.trim().replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replaceAll('/', '-');
    const parts = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    return parts ? `${parts[1]}-${parts[2].padStart(2, '0')}-${parts[3].padStart(2, '0')}` : text;
}
export function moveDate(value, days) {
    const date = new Date(`${value}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10);
}
export function monthGrid(month) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return [];
    const first = `${month}-01`;
    const start = moveDate(first, -((new Date(`${first}T12:00:00Z`).getUTCDay() + 1) % 7));
    return Array.from({ length: 42 }, (_, index) => moveDate(start, index));
}
export function moveMonth(month, delta) {
    const date = new Date(`${month}-01T12:00:00Z`); date.setUTCMonth(date.getUTCMonth() + delta); return date.toISOString().slice(0, 7);
}
export function nextEnabled(options, active, direction) {
    if (!options.length || options.every(option => option.disabled)) return -1;
    if (active < 0) active = direction > 0 ? -1 : options.length;
    for (let count = 1; count <= options.length; count++) { const index = (active + direction * count + options.length * 2) % options.length; if (!options[index].disabled) return index; }
    return -1;
}
