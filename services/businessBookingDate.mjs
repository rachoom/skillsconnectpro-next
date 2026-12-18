// Whole-day visit windows are represented by South African midnight and the following midnight.
const DAY=86400000, SA_OFFSET=7200000;
export function businessToday(now=Date.now()){
 return new Date(now+SA_OFFSET).toISOString().slice(0,10);
}
export function businessBookingDateWindow(value,now=Date.now()){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const start=Date.parse(value+'T00:00:00+02:00');
 if(!Number.isFinite(start)||businessToday(start)!==value)return null;
 const today=Date.parse(businessToday(now)+'T00:00:00+02:00');
 if(start<today||start>today+365*DAY)return null;
 return {start,end:start+DAY};
}
export function isDateOnlyBooking(start,end){
 const a=typeof start==='number'?start:Date.parse(start),b=typeof end==='number'?end:Date.parse(end);
 return Number.isFinite(a)&&Number.isFinite(b)&&b-a===DAY&&(a+SA_OFFSET)%DAY===0;
}
export function formatBusinessBookingDate(value,dateOnly=false,full=false){
 return new Intl.DateTimeFormat('en-ZA',{dateStyle:full?'full':'medium',...(dateOnly?{}:{timeStyle:'short'}),timeZone:'Africa/Johannesburg'}).format(new Date(value));
}
export function bookingResponseExpiry(start,end,now=Date.now()){
 return Math.min(isDateOnlyBooking(start,end)?end:start,now+30*DAY);
}
