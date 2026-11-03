"use client";

import { useRef } from "react";
import { Printer } from "lucide-react";

const ID = "gs-print-root";

const CSS = `
@media screen { #${ID} { display: none !important; } }
@media print {
  @page { size: A4 portrait; margin: 12mm; }
  body > *:not(#${ID}) { display: none !important; }
  #${ID} { display: block !important; color: #000; background: #fff; font-size: 12px; }
  #${ID} table { width: 100%; border-collapse: collapse; }
  #${ID} th, #${ID} td { border-bottom: 1px solid #ccc; padding: 3px 6px; text-align: left; }
  #${ID} h1 { font-size: 18px; margin: 0; }
  #${ID} .gs-sub { color: #444; margin: 2px 0 10px; }
  #${ID} tr { break-inside: avoid; }
  html, body { background: #fff !important; height: auto !important; overflow: visible !important; }
}`;

// Prints only the wrapped section, with a school heading, date and title.
export function printElement(el: HTMLElement | null, title: string) {
  if (!el) return;
  document.getElementById(ID)?.remove();
  const root = document.createElement("div");
  root.id = ID;
  const clone = el.cloneNode(true) as HTMLElement;
  clone.style.display = "block";
  clone.querySelectorAll("button, input, select, textarea, .no-print").forEach((n) => n.remove());
  const head = document.createElement("div");
  const when = new Date().toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" });
  head.innerHTML = `<h1>Glory Schools, Okuku</h1><div class="gs-sub"><b></b> &middot; printed ${when}</div>`;
  head.querySelector("b")!.textContent = title;
  root.appendChild(head);
  root.appendChild(clone);
  document.body.appendChild(root);
  const cleanup = () => {
    root.remove();
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
}

export function PrintArea({ title, children, printAllChildren, showPrint = true }: { title: string; children: React.ReactNode; printAllChildren?: React.ReactNode; showPrint?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const allRef = useRef<HTMLDivElement>(null);
  return (
    <div>
      <style>{CSS}</style>
      <div className="mb-1 flex justify-end gap-2">
        {showPrint ? <button type="button" onClick={() => printElement(ref.current, title)} className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted">
          <Printer className="h-3.5 w-3.5" /> Print
        </button> : null}
        {printAllChildren ? (
          <button type="button" onClick={() => printElement(allRef.current, `${title} — All Classes`)} className="inline-flex items-center gap-1 rounded-md border border-primary bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:opacity-90">
            <Printer className="h-3.5 w-3.5" /> Print All
          </button>
        ) : null}
      </div>
      <div ref={ref}>{children}</div>
      {printAllChildren ? <div ref={allRef} style={{ display: "none" }}>{printAllChildren}</div> : null}
    </div>
  );
}
