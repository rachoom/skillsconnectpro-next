/**
 * Every activity card links to the authorised, existing business function
 * represented by its event. Historic events never mutate records.
 */
/**
 * @param {{event_type?:string|null, detail?:string|null}} event
 * @param {{organisationId:string, requestId:string, contractors?:Array<{id:string,display_name:string}>, canManage?:boolean}} options
 */
export function businessActivityDestination(event,{organisationId,requestId,contractors=[],canManage=false}){
 const base='/business/workspace/requests/'+encodeURIComponent(requestId)+'?org='+encodeURIComponent(organisationId);
 const type=String(event?.event_type||'').trim().toLowerCase();
 const detail=String(event?.detail||'');
 if(type.includes('booking')||type==='contractor_booking_reply'||/booking|availability request/i.test(detail)){
  return {href:base+'#request-bookings',actionLabel:'View contractor bookings'};
 }
 if(type.startsWith('exchange_')) return {href:base+'#request-quotes',actionLabel:'View linked quotation'};
 if(type.startsWith('quote_')||/quotation|quote (recorded|approved|rejected)/i.test(detail)){
  return {href:base+'#request-quotes',actionLabel:'View quotations'};
 }
 if(/^Preferred SCP provider:/i.test(detail))return {href:base+'#request-bookings',actionLabel:'View selected SCP provider'};
 if(type==='contractor_assigned'||/^assigned contractor:/i.test(detail)){
  const eventName=detail.match(/^assigned contractor:\s*(.+)$/i)?.[1]?.trim().toLocaleLowerCase('en-ZA');
  const matches=eventName?contractors.filter(c=>String(c.display_name||'').trim().toLocaleLowerCase('en-ZA')===eventName):[];
  if(matches.length===1&&matches[0].id){
   return {href:'/business/workspace/contractors/'+encodeURIComponent(matches[0].id)+'?org='+encodeURIComponent(organisationId),actionLabel:'View contractor record'};
  }
  return {href:'/business/workspace?org='+encodeURIComponent(organisationId)+'&tab=contractors&focus=records',actionLabel:'View contractor directory'};
 }
 if(type==='payment_recorded'||type==='invoice_recorded'||/^(payment|invoice)_/.test(type)){
  return {href:base+'#request-costs',actionLabel:'View recorded costs'};
 }
 if(type==='status_changed'){
  return {href:base+(canManage?'#request-progress':'#request-brief'),actionLabel:canManage?'View work progress':'View maintenance request'};
 }
 // A request-created event, or an unclassified legacy event, remains
 // accessible from the original maintenance brief without guessing a record.
 return {href:base+'#request-brief',actionLabel:'View maintenance request'};
}
