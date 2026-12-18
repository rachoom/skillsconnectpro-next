/** Approved decorative imagery. These pictures never represent a customer record. */
export const businessVisuals = {
 operations:{src:'/images/business/business-desk.webp',width:954,height:677,position:'50% 52%'},
 people:{src:'/images/business/business-hero-team.webp',width:1600,height:819,position:'70% 45%'},
 properties:{src:'/images/business/property-portfolio.webp',width:1600,height:800,position:'65% 50%'},
 maintenance:{src:'/images/business/maintenance-care.webp',width:1600,height:819,position:'67% 42%'},
 contractors:{src:'/images/business/contractor-team.webp',width:1600,height:800,position:'50% 42%'},
 reports:{src:'/images/business/financial-reports.webp',width:1600,height:800,position:'60% 50%'},
} as const;
export type BusinessVisualKind=keyof typeof businessVisuals;
export type BusinessSectionVisual={image:BusinessVisualKind;title:string;description:string};
export const businessSectionVisuals:Record<string,BusinessSectionVisual>={
 overview:{image:'operations',title:'Make every workday count.',description:'Stay on top of your properties, maintenance and contractor activity.'},
 sites:{image:'properties',title:'A clear view of every property.',description:'Keep site details, responsibilities and maintenance history together.'},
 requests:{image:'maintenance',title:'Keep good places working.',description:'Give every repair a clear next step, from the first report to completion.'},
 schedule:{image:'contractors',title:'A clear diary for every visit.',description:'Plan appointments and keep contractor confirmations in one place.'},
 contractors:{image:'contractors',title:'Your people. Your trusted network.',description:'Keep existing relationships close and find extra skills when you need them.'},
 quotes:{image:'reports',title:'Clear quotes. Confident decisions.',description:'Compare recorded quotations and keep authorised approvals in view.'},
 reports:{image:'reports',title:'See the work behind the numbers.',description:'Review recorded activity and expenditure, with estimates kept separate.'},
 settings:{image:'people',title:'Built around your team.',description:'Manage the people who have access to your business workspace.'},
 people:{image:'people',title:'Built around people.',description:'Bring your team together around the work that matters.'},
};
