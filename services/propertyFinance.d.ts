export type LedgerEntry={id:string;tenancy_id:string;kind:string;amount_cents:number;effective_on:string;due_on:string|null;description:string;reference:string;reverses_id:string|null;created_at?:string;source_key?:string};
export function toCents(v:unknown):number;
export function ledgerSummary(entries:LedgerEntry[],asOf?:string):{charged:number;paid:number;credited:number;balance:number;arrears:number;deposit:number};
export function portfolioOutstanding(entries:LedgerEntry[],asOf?:string):{balance:number;arrears:number};
export function csvCell(v:unknown):string;
export function parsePropertyCsv(v:string):Record<string,string>[];
