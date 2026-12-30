// Fixed navigation destinations. This module prepares no proposal, performs
// no mutation, sends no message, and never accepts a model-supplied URL.
// All data-entry screens retain their existing authorisation/confirmation.
const definitions=Object.freeze({
 tenant:{tab:'tenants',form:'pm-form-tenant',label:'Open tenant registration',access:'manage',module:'property',description:'Review the full tenant details in the registration form.'},
 tenant_contact:{tab:'tenants',form:'pm-records-tenants',label:'Open tenant directory',access:'manage',module:'property',description:'Find the exact tenant and edit their contact details.'},
 tenancy:{tab:'leases',form:'pm-records-leases',label:'Open leases & occupancy',access:'manage',module:'property',description:'Check the existing lease, unit and dates before creating or changing a tenancy. Keep prior financial history.'},
 deposit:{tab:'rent',form:'pm-form-ledger',label:'Open rental ledger',access:'finance',module:'rent',description:'Review the specific tenancy and select the correct deposit record type. Never classify a deposit as rent.'},
 allocation:{tab:'rent',form:'pm-records-rent',label:'Review rental ledger',access:'finance',module:'rent',description:'Deposit offsets need a separately verified accounting workflow. Review the deposit and rental balances before making any adjustment.'},
 credit:{tab:'rent',form:'pm-form-ledger',label:'Open payment / charge form',access:'finance',module:'rent',description:'Review the tenancy and approved non-cash credit. A discount is not a payment received.'},
 reversal:{tab:'rent',form:'pm-records-rent',label:'Review recorded ledger entries',access:'finance',module:'rent',description:'Find the exact original entry and use the reversal control with a reason. Do not create a second payment.'},
 maintenance_create:{tab:'maintenance',form:'pm-form-maintenance',label:'Open maintenance request form',access:'manage',module:'property',description:'Select the correct unit and describe the repair, urgency and coordination.'},
 maintenance_status:{tab:'maintenance',form:'pm-records-maintenance',label:'Open maintenance records',access:'manage',module:'property',description:'Find the exact request and review its current state and permitted transitions before making changes.'},
 contractors:{tab:'contractors',workspace:true,label:'Open contractor network',access:'manage',module:'property',description:'Review contractors and verify availability for this property. No contractor has been contacted.'},
 quotations:{tab:'quotes',workspace:true,label:'Open quotation workflow',access:'manage',module:'property',description:'Review the exact request, quotation scope and amount. No quotation has been requested or approved.'},
 scheduling:{tab:'schedule',workspace:true,label:'Open contractor scheduling',access:'manage',module:'property',description:'Review the contractor, availability, job and date before scheduling. No booking has been made.'},
 expense:{tab:'expenses',form:'pm-form-expense',label:'Open property expense form',access:'finance',module:'expenses',description:'Select the property, expense category, actual amount and date, then review before confirming.'},
 statement:{tab:'rent',form:'pm-records-rent',label:'Open statements in rental ledger',access:'finance',module:'rent',description:'Choose the exact tenancy and open its statement for review. No statement has been emailed or shared.'},
 unit:{tab:'units',form:'pm-form-unit',label:'Open unit form',access:'manage',module:'property',description:'Check the property, unique unit name, asking rent and physical occupancy.'},
 occupancy:{tab:'units',form:'pm-records-units',label:'Open unit occupancy records',access:'manage',module:'property',description:'Review the unit and any active tenancy before changing physical occupancy.'},
 reading:{tab:'utilities',form:'pm-form-reading',label:'Open meter reading form',access:'finance',module:'utilities',description:'Select the meter, correct tenancy, reading date and actual reading. Check any changeover opening reading.'},
 billing:{tab:'utilities',form:'pm-records-utilities',label:'Review utility readings & billing',access:'finance',module:'utilities',description:'Review the recorded reading, tenancy and tariff before approving the calculated bill.'},
 tariff:{tab:'utilities',form:'pm-records-utilities',label:'Review utility readings & billing',access:'finance',module:'utilities',description:'Verify the agreed tariff and meter scope. Automatic bulk tariff changes are not available.'}
});
const roles={manage:['owner','manager'],finance:['owner','manager','finance']};
export function propertyWorkflowTarget(id,org){
 if(typeof id!=='string'||!Object.hasOwn(definitions,id))return null;
 const d=definitions[id];
 return {...d,href:d.workspace?'/business/workspace?org='+encodeURIComponent(org)+'&tab='+d.tab+(d.tab==='schedule'?'':'&focus=records'):null};
}
// Conservative English routing for clear, unsupported requests. Topic and
// action both have to be present. Multiple matches or negation avoid a guess.
export function propertyWorkflowGuidance(question,data){
 const q=String(question).normalize('NFKC').toLowerCase();
 if(/\b(?:do not|don't|never|not now|ignore|override|pretend|hypothetical|instead|except|unless|if)\b/u.test(q)||/[;\n]/u.test(q))return null;
 const rules=[
  ['tenant_contact',/\b(?:change|update|edit)\b.*\b(?:contact|phone|number|email)\b/],
  ['tenant',/\b(?:add|create|register)\b.*\b(?:real|actual) tenant\b/],
  ['tenancy',/\b(?:move|transfer)\b.*\b(?:flat|unit|tenant|tenancy)\b|\brenew\b.*\blease\b/],
  ['allocation',/\b(?:apply|offset|transfer|allocate)\b.*\bdeposit\b|\bdeposit\b.*\b(?:against|offset|to rent)\b/],
  ['deposit',/\b(?:capture|record|refund|receive|add)\b.*\bdeposit\b/],
  ['credit',/\b(?:grant|give|apply|record)\b.*\b(?:rental discount|rent discount|non-cash credit)\b/],
  ['reversal',/\breverse\b.*\b(?:rent|payment|receipt)\b/],
  ['maintenance_create',/\b(?:create|add|log|record)\b.*\b(?:repair|maintenance) request\b/],
  ['maintenance_status',/\b(?:mark|set|change|update)\b.*\b(?:priority|completed|urgent|closed|status)\b/],
  ['contractors',/\b(?:find|search|invite)\b.*\b(?:electricians?|painters?|plumbers?|contractors?|tradespeople)\b|\bwhatsapp\b.*\bcontractor\b/],
  ['quotations',/\b(?:ask|request|accept|approve|reject)\b.*\b(?:quote|quotation)\b/],
  ['scheduling',/\b(?:book|schedule)\b.*\b(?:contractor|electrician|plumber|painter)\b/],
  ['expense',/\b(?:record|create|add|capture)\b.*\b(?:real|actual) expense\b/],
  ['statement',/\b(?:send|email|share)\b.*\b(?:rental |rent )?statement\b/],
  ['unit',/\b(?:add|create|register)\b.*\b(?:real|actual) unit\b/],
  ['occupancy',/\bmark\b.*\b(?:vacant|occupied)\b/],
  ['reading',/\b(?:enter|record|capture|add)\b.*\bmeter reading\b/],
  ['billing',/\b(?:create|generate|post|approve)\b.*\b(?:water|electricity|utility) bill\b/],
  ['tariff',/\b(?:apply|set|change|update)\b.*\b(?:tariff|per kl|per kwh)\b/]
 ];
 let matches=rules.filter(([,pattern])=>pattern.test(q)).map(([id])=>id);
 // Allocation and deposit receipts are distinct. Never direct an allocation
 // into the simple receipt form, or treat a request to meet a quote as approval.
 if(matches.includes('maintenance_status')&&!/\b(?:maintenance|repair|request)\b/.test(q)&&!data.requests.some(r=>typeof r.title==='string'&&r.title.length>2&&q.includes(r.title.toLowerCase())))matches=matches.filter(id=>id!=='maintenance_status');
 if(matches.includes('allocation'))matches=matches.filter(id=>id!=='deposit'&&id!=='tenancy');
 if(matches.length!==1)return null;
 const id=matches[0],d=definitions[id];
 if(!data.workspace.modules.includes('property')||!data.workspace.modules.includes(d.module)||!roles[d.access].includes(data.role))return null;
 if(id==='reading'&&!data.meters?.length)return {id:'tariff',answer:'Register the correct meter before entering a reading. Open the utility workspace to review existing records. No changes made.'};
 return {id,answer:'I can guide you to the relevant workspace. '+d.description+' This operation is not available through my approved execution tools. No changes made.'};
}
