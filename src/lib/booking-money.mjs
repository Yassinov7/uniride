// Display previews only. PostgreSQL remains the authority for all money writes.
export function bookingTotal(fare, count) {
    if(typeof fare!=='string'||!/^\d+(?:\.\d+)?$/.test(fare)||!Number.isInteger(count)||count<0||count>28)return null;
    const [whole,fraction='']=fare.split('.');const value=(BigInt(whole+fraction)*BigInt(count)).toString().padStart(fraction.length+1,'0');
    return fraction.length ? value.slice(0,-fraction.length)+'.'+value.slice(-fraction.length) : value;
}
