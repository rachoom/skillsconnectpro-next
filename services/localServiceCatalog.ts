export const LOCAL_SERVICES = [
  {
    "trade": "plumbers",
    "area": "springs",
    "label": "Plumbers",
    "place": "Springs",
    "pattern": "plumb",
    "description": "Leaking taps, blocked drains, toilet repairs and geyser-related plumbing.",
    "guide": "If water is leaking indoors, describe the source, whether you can isolate the supply, and whether other fixtures are affected. For a geyser or concealed pipe leak, ask for an inspection before agreeing on a repair.",
    "question": "Is the leak continuous or only when a tap is used? Can you safely stop the water supply?",
    "compare": "Ask whether the quotation includes call-out, parts, labour and any follow-up leak testing."
  },
  {
    "trade": "electricians",
    "area": "boksburg",
    "label": "Electricians",
    "place": "Boksburg",
    "pattern": "electric",
    "description": "Fault finding, tripping circuits, lighting and electrical installations.",
    "guide": "Explain whether the fault affects one appliance, one circuit or the whole property. If there is smoke, burning or exposed wiring, keep away and arrange urgent professional assistance.",
    "question": "When did the fault start? Is it intermittent? Has any recent electrical work taken place?",
    "compare": "Ask about appropriate registration, testing and whether a certificate of compliance is required."
  },
  {
    "trade": "builders",
    "area": "benoni",
    "label": "Builders",
    "place": "Benoni",
    "pattern": "build|contractor",
    "description": "Brickwork, plastering, extensions and renovation projects.",
    "guide": "For a renovation, distinguish repairs from structural changes. Include approximate dimensions, photographs and whether the property will be occupied during construction.",
    "question": "Is this a repair, extension or new structure? Are drawings or approvals already available?",
    "compare": "Compare written scopes, materials, staged payments and exclusions rather than headline prices alone."
  },
  {
    "trade": "painters",
    "area": "brakpan",
    "label": "Painters",
    "place": "Brakpan",
    "pattern": "paint",
    "description": "Interior and exterior painting, surface preparation and repainting.",
    "guide": "State the number of rooms or exterior wall areas and whether surfaces are peeling, damp or recently plastered. Surface preparation can materially change a quote.",
    "question": "Which surfaces need painting? Is there moisture damage or old flaking paint?",
    "compare": "Confirm preparation, primer, number of coats, paint supply and cleanup."
  },
  {
    "trade": "contractors",
    "area": "tsakane",
    "label": "General contractors",
    "place": "Tsakane",
    "pattern": "contractor|build",
    "description": "Multi-trade repairs, renovations and property maintenance.",
    "guide": "List each part of the job, for example ceiling repairs, plastering and painting, and identify which must happen first. Ask who will coordinate specialist trades.",
    "question": "Which tasks are involved, and are any urgent? Is there an existing scope or budget?",
    "compare": "Ask for a breakdown by trade, responsibility for materials, and the proposed sequence of work."
  },
  {
    "trade": "cleaners",
    "area": "brakpan",
    "label": "Cleaners",
    "place": "Brakpan",
    "pattern": "clean",
    "description": "Domestic cleaning, deep cleaning and once-off property cleaning.",
    "guide": "Specify whether this is regular housekeeping, moving-related cleaning or a deep clean. Mention the number of rooms, bathrooms, and any special surfaces.",
    "question": "How large is the property? Do you need supplies included or will you provide them?",
    "compare": "Confirm the included tasks, team size, expected duration and any extra charges."
  },
  {
    "trade": "cleaners",
    "area": "benoni",
    "label": "Cleaners",
    "place": "Benoni",
    "pattern": "clean",
    "description": "Household, office and move-in or move-out cleaning.",
    "guide": "For a move-out or office clean, list the areas that need extra attention, such as kitchens, windows or empty cupboards, and specify access times.",
    "question": "Is the property furnished or empty? Are there stairs, pets or access restrictions?",
    "compare": "Ask whether window cleaning, equipment and cleaning products are included."
  },
  {
    "trade": "plumbers",
    "area": "brakpan",
    "label": "Plumbers",
    "place": "Brakpan",
    "pattern": "plumb",
    "description": "Pipe repairs, leaking fixtures, blocked drains and maintenance.",
    "guide": "When several fixtures drain slowly, describe which ones and whether the problem is isolated to one room. Avoid agreeing to major excavation before the cause is assessed.",
    "question": "Which fixtures are affected, and has the blockage happened before?",
    "compare": "Ask how the blockage or leak will be diagnosed and what work requires a separate quote."
  },
  {
    "trade": "electricians",
    "area": "springs",
    "label": "Electricians",
    "place": "Springs",
    "pattern": "electric",
    "description": "Electrical repairs, lighting and safe fault assessment.",
    "guide": "If power trips repeatedly, note which equipment was running and whether the issue affects one room or several. Do not repeatedly reset a circuit that continues to trip.",
    "question": "Which circuits are affected? Has there been a recent outage or new appliance?",
    "compare": "Confirm the diagnostic call-out charge and whether remedial work is quoted separately."
  },
  {
    "trade": "tilers",
    "area": "benoni",
    "label": "Tilers",
    "place": "Benoni",
    "pattern": "tiler|tiling",
    "description": "Floor and wall tiling, tile replacement and renovation finishes.",
    "guide": "Provide approximate square metres and whether old tiles must be removed. Mention uneven surfaces, wet areas and any tiles already purchased.",
    "question": "What is the surface area and tile size? Does the surface need preparation?",
    "compare": "Confirm adhesive, grout, waterproofing where applicable, cuts, removal and waste disposal."
  },
  {
    "trade": "builders",
    "area": "boksburg",
    "label": "Builders",
    "place": "Boksburg",
    "pattern": "build|contractor",
    "description": "Building repairs, renovations, brickwork and plastering.",
    "guide": "Separate cosmetic repairs from suspected structural defects. For larger works, share dimensions and any existing plans; arrange a site visit where needed.",
    "question": "Are there cracks, water damage or changes to walls? Is access restricted?",
    "compare": "Check what the quote includes, who manages specialist work and whether approvals are needed."
  },
  {
    "trade": "painters",
    "area": "springs",
    "label": "Painters",
    "place": "Springs",
    "pattern": "paint",
    "description": "Property repainting, interior walls and exterior maintenance.",
    "guide": "For exterior work, include photographs of walls, trim and hard-to-reach areas. Describe existing paint condition and whether repairs are needed before coating.",
    "question": "How many surfaces need treatment? Are there high walls or access constraints?",
    "compare": "Confirm surface preparation, weather-dependent scheduling, paint products and cleanup."
  }
] as const;
export type LocalService = (typeof LOCAL_SERVICES)[number];
export const localPath=(s:LocalService)=>'/services/'+s.trade+'/'+s.area;
export const localService=(trade:string,area:string)=>LOCAL_SERVICES.find(s=>s.trade===trade&&s.area===area);
export const assistantPath=(s:LocalService)=>'/assistant?'+new URLSearchParams({prompt:'I need '+s.label.toLowerCase()+' in '+s.place+', Ekurhuleni. ',utm_source:'local_service',utm_medium:'organic_landing',utm_campaign:s.trade+'_'+s.area}).toString();
export const intakePath=(s:LocalService)=>'/get-help?'+new URLSearchParams({description:'I need '+s.label.toLowerCase()+' in '+s.place+', Ekurhuleni.',utm_source:'local_service',utm_medium:'organic_landing',utm_campaign:s.trade+'_'+s.area}).toString();
