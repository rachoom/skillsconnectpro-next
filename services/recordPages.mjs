// Ask for the next page even after a short read. PostgREST can enforce a lower limit.
// Every query must be rebuilt with its original account or organisation scope.
/**
 * @param {() => any} makeQuery
 * @returns {Promise<{data:any[],error:null}|{data:null,error:Error}>}
 */
export async function readById(makeQuery) {
  const data = [];
  let cursor;
  for (;;) {
    const query = makeQuery().order('id', {ascending:true}).limit(500);
    const result = await (cursor === undefined ? query : query.gt('id', cursor));
    if (result.error || !Array.isArray(result.data))
      return {data:null, error:result.error || new Error('Records unavailable')};
    const rows = result.data;
    if (!rows.length) return {data, error:null};
    const last = rows[rows.length - 1].id;
    if (last == null || last === cursor) return {data:null, error:new Error('Page cursor unavailable')};
    data.push(...rows);
    cursor = last;
  }
}

/** @template T @param {T[]} rows @param {unknown} requested @param {number} size */
export function pageOf(rows, requested, size) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const n = Number(requested);
  const page = Number.isSafeInteger(n) ? Math.max(1, Math.min(n, pages)) : 1;
  return {page,pages,rows:rows.slice((page-1)*size,page*size)};
}

/**
 * @template {{status:string,priority:string,created_at:string,coordination:string,due_at?:string|null}} T
 * @param {T[]} requests @param {number} now
 * @returns {T[]}
 */
export function interventions(requests, now) {
  const urgency = r => r.priority === 'emergency' ? 0 : r.status === 'disputed' ? 1 : 2;
  return requests.filter(r => !['completed','closed','cancelled'].includes(r.status) &&
    (urgency(r)<2 || ['assisted','managed'].includes(r.coordination) ||
      (r.due_at && Date.parse(r.due_at)<now)))
    .sort((a,b)=>urgency(a)-urgency(b) || Date.parse(a.created_at)-Date.parse(b.created_at));
}
