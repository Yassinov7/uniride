export function numberedReturns(schedule,minute,ownRideId) {
 const rides=[...(schedule?.rides||[])].sort((a,b)=>a.time.localeCompare(b.time)||a.id.localeCompare(b.id));
 const total=Math.max(schedule?.expected||0,rides.length);
 return {total,remaining:Math.max(0,total-rides.length),rides:rides.map((ride,index)=>({...ride,number:index+1,last:index+1===total,own:ride.id===ownRideId,departed:Number(ride.time.slice(0,2))*60+Number(ride.time.slice(3,5))<=minute}))};
}
