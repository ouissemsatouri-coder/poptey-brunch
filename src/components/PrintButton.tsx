"use client";

export function PrintButton({ label = "Imprimer" }: { label?: string }) {
  return (
    <button className="btn-admin" type="button" onClick={() => window.print()}>
      🖨 {label}
    </button>
  );
}
