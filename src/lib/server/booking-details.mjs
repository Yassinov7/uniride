import { allRows } from './data.mjs';
export async function attachBookingDetails(db, records) {
    const ids = records.map(record => record.id);
    const details = [];
    try {
        for (let i=0;i<ids.length;i+=100) details.push(...await allRows(() => db.from('uniride_daily_bookings_v15').select('request_id,total,go_fare,return_fare,policy,cutoff,active,cancelled_at,cancel_reason').in('request_id',ids.slice(i,i+100)).order('request_id')));
    } catch (error) { if (['PGRST205','42P01'].includes(error.code)) return records; throw error; }
    if(!details.length)return records;
    const entries=[];
    for(let i=0;i<ids.length;i+=100)entries.push(...await allRows(()=>db.from('uniride_booking_entries_v15').select('request_id,kind,amount').in('request_id',ids.slice(i,i+100)).order('entry_key')));
    for(const detail of details){detail.charged=entries.filter(e=>e.request_id===detail.request_id&&e.kind==='charge').reduce((n,e)=>n+Number(e.amount),0);detail.refunded=entries.filter(e=>e.request_id===detail.request_id&&e.kind==='refund').reduce((n,e)=>n+Number(e.amount),0);}
    const byId = new Map(details.map(item => [item.request_id,item]));
    return records.map(record => { const finance=byId.get(record.id); return finance ? { ...record, finance, status: finance.cancelled_at ? 'cancelled' : record.status } : record; });
}
