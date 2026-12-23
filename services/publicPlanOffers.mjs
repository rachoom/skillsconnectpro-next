import {planRand} from './planPrices.mjs';

// These are the public offers. Historical plan codes remain valid for grants,
// pending payment confirmations and already-purchased access.
export const homeownerPlanCodes = Object.freeze(['free','basic_30','personal_gold_monthly']);
export const propertyPlanCodes = Object.freeze(['property_essential','property_gold','property_executive']);
export function canStartHomeownerCheckout(code) {
  return code==='basic_30';
}

/** @typedef {{audience:'homeowners'|'property',name:string,price:number,summary:string,highlights:string[],workspace:string,workspaceLabel:string}} UpcomingPlan */
/** @type {Readonly<Record<string,UpcomingPlan>>} */
export const upcomingPlans = Object.freeze({
  personal_gold_monthly: {
    audience:'homeowners', name:'Personal Gold', price:planRand.personal_gold_monthly,
    summary:'For households that want ongoing support with projects and everyday maintenance.',
    highlights:['Ongoing project organisation','Planned expanded AI and photo assistance','Planned voice interaction'],
    workspace:'/assistant', workspaceLabel:'Explore the assistant',
  },
  property_essential: {
    audience:'property', name:'Property Essential', price:planRand.property_essential,
    summary:'For landlords organising their rental portfolio and day-to-day repairs.',
    highlights:['Properties, units and tenant records','Maintenance request tracking','Rent and expense records'],
    workspace:'/business/property', workspaceLabel:'Explore Property Management',
  },
  property_gold: {
    audience:'property', name:'Property Gold', price:planRand.property_gold,
    summary:'For property managers coordinating contractors, approvals and maintenance.',
    highlights:['Property and tenant administration','Contractor coordination and approvals','Portfolio reporting and planned expanded AI assistance'],
    workspace:'/business/property', workspaceLabel:'Explore Property Management',
  },
  property_executive: {
    audience:'property', name:'Property Executive', price:planRand.property_executive,
    summary:'For managers overseeing larger portfolios and teams.',
    highlights:['Multi-property operations','Team roles and controlled access','Reporting and operational oversight'],
    workspace:'/business/property', workspaceLabel:'Explore Property Management',
  },
});
/** @param {unknown} code @returns {UpcomingPlan|null} */
export function getUpcomingPlan(code) {
  return typeof code==='string'&&Object.hasOwn(upcomingPlans,code)?upcomingPlans[code]:null;
}
