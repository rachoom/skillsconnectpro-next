'use client';

export function PrintDocumentButton() {
  return <button type="button" onClick={() => window.print()}
    className="rounded-xl bg-[#ffe14b] px-5 py-3 font-bold text-[#1a1507] print:hidden">
    Print / save as PDF
  </button>;
}
