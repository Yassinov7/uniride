export function expandedBookingDates(dates,weeks) {
    if(!Array.isArray(dates)||!Number.isInteger(weeks)||weeks<1||weeks>4)return [];
    return Array.from({length:weeks},(_,week)=>dates.map(date=>new Date(Date.parse(date+'T12:00:00Z')+week*7*86400000).toISOString().slice(0,10))).flat().sort();
}
