export function numberedReturns(schedule,minute,ownRideId) {
 const minutes=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)?Number(value.slice(0,2))*60+Number(value.slice(3,5)):null;
 const rides=(Array.isArray(schedule?.rides)?schedule.rides:[]).filter(ride=>ride&&typeof ride.id==='string').map(ride=>({...ride,minute:minutes(ride.time)})).sort((a,b)=>(a.minute??Infinity)-(b.minute??Infinity)||a.id.localeCompare(b.id));
 const expected=Number.isSafeInteger(schedule?.expected)&&schedule.expected>=0?schedule.expected:0;
 const total=Math.max(expected,rides.length), validMinute=Number.isFinite(minute)&&minute>=0&&minute<1440;
 return {total,remaining:Math.max(0,total-rides.length),rides:rides.map((ride,index)=>({...ride,number:index+1,last:index+1===total,own:ride.id===ownRideId,departed:validMinute&&ride.minute!==null&&ride.minute<=minute}))};
}

export function returnProgress(data) {
 const board=numberedReturns(data?.schedule,data?.clock?.minute,data?.ride?.id);
 const departed=board.rides.filter(ride=>ride.departed);
 const current=departed.at(-1)||null, next=board.rides.find(ride=>!ride.departed&&ride.minute!==null)||null;
 const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
 return {...board,current,next,departedCount:departed.length,finishedCount:count(data?.queue?.finished_count),waitingCount:count(data?.queue?.waiting_count),own:board.rides.find(ride=>ride.own)||null};
}
