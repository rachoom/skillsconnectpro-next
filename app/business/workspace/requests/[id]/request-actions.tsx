'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { RecordForm } from '../../workspace';
import type { BusinessQuote } from '../../types';
import styles from '../../workspace.module.css';

type Props = { organisationId: string; requestId: string; role: string; waitingForProvider?:boolean; closed?:boolean; completed?:boolean; quote?: BusinessQuote };
export function RequestActions({ organisationId, requestId, role, quote, waitingForProvider, closed, completed }: Props) {
  const router=useRouter();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const canCoordinate=!closed && ['owner','manager','coordinator'].includes(role);
  const canApprove=!closed && ['owner','manager','finance'].includes(role);
  const canRecordMoney=['owner','finance'].includes(role);
  async function submit(action: string, extra: Record<string,unknown>) {
    setBusy(true);setMessage('');
    try {
      const response=await fetch('/api/business/records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,organisationId,requestId,...extra})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Unable to update the request.');
      setMessage('Saved.');router.refresh();return true;
    } catch(e){setMessage(e instanceof Error?e.message:'Please try again.');}
    finally{setBusy(false);}
  }
  async function recordMoney(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;
    const fields=Object.fromEntries(new FormData(form));
    if (!window.confirm(`Record a ${fields.kind} total of R${Number(fields.amount).toFixed(2)}? This is an internal record, not a payment transaction.`)) return;
    const saved=await submit('record_financial',{kind:fields.kind,amount:Number(fields.amount),confirm:true});
    if(saved)form.reset();
  }
  if (quote) return quote.status==='submitted' && canApprove ? <div className={styles.actions}><button disabled={busy} onClick={()=>{if(window.confirm(`Approve ${quote.contractor_name}'s quotation of R${Number(quote.amount).toFixed(2)}? This records your authorisation.`))void submit('decide_quote',{quoteId:quote.id,decision:'approved',confirm:true});}}>Approve</button><button disabled={busy} onClick={()=>{if(window.confirm('Reject this quotation?'))void submit('decide_quote',{quoteId:quote.id,decision:'rejected',confirm:true});}}>Reject</button><button disabled={busy} onClick={()=>{if(window.confirm('Record a revision request? Contact the contractor separately.'))void submit('decide_quote',{quoteId:quote.id,decision:'revision_requested',confirm:true});}}>Request revision</button>{message&&<small role="status">{message}</small>}</div> : null;
  return <>{completed&&['owner','manager','coordinator'].includes(role)&&
    <section className={styles.panel}><button type="button" disabled={busy} onClick={()=>{
      if(window.confirm('Close the completed repair? This will not record a payment.'))void submit('set_status',{status:'closed'});
    }}>Close completed repair</button>{message&&<p role="status">{message}</p>}</section>}{canCoordinate && <><RecordForm action="record_quote" organisationId={organisationId} label="Record quotation"><h2>Record a quotation</h2><input type="hidden" name="requestId" value={requestId} /><label>Contractor name<input name="contractorName" required minLength={2} /></label><label>Quoted amount (ZAR)<input name="amount" type="number" min="0" step="0.01" required /></label><label>Notes<textarea name="notes" maxLength={2000} /></label><p className={styles.fine}>Recording a quote does not approve expenditure or notify the contractor.</p></RecordForm><section className={styles.panel} id="request-progress" tabIndex={-1} data-business-scroll-target><h2>Update progress</h2>{waitingForProvider&&<p>Once the approved provider marks the job completed, you can confirm completion here.</p>}<p className={styles.fine}>To schedule a visit, use Contractor scheduling above. Moving a job through progress stages does not notify anyone.</p><div className={styles.actions}>{[['assessment_required','Assess'],['contractor_sourcing','Source contractor'],['awaiting_quotations','Await quotes'],['in_progress','In progress'],['awaiting_confirmation','Confirm completion'],['completed','Completed'],['on_hold','On hold'],['cancelled','Cancel']].map(([status,label])=><button key={status} disabled={busy||(status==='completed'&&waitingForProvider)} onClick={()=>{if(status!=='cancelled'||window.confirm('Cancel this repair, any unfinished linked job, pending quotations and outstanding bookings? Contact the contractor separately. No message will be sent.'))void submit('set_status',{status});}}>{label}</button>)}</div>{message&&<p role="status" className={styles.fine}>{message}</p>}</section></>}{canRecordMoney&&<form className={styles.form} id="request-money-form" tabIndex={-1} data-business-scroll-target onSubmit={recordMoney}><h2>Record invoice or payment</h2><label>Record type<select name="kind"><option value="invoice">Invoice total</option><option value="payment">Payment total</option></select></label><label>Total amount (ZAR)<input name="amount" type="number" min="0" step="0.01" required /></label><p className={styles.fine}>Enter the cumulative total, including earlier receipts. Record the invoice first. Saving does not move money.</p><button disabled={busy}>Confirm record</button>{message&&<p role="status">{message}</p>}</form>}</>;
}
