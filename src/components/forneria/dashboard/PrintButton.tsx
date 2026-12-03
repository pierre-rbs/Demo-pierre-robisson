"use client";
import { Printer } from "lucide-react";
import { Button } from "../ui";

/** Imprimer / enregistrer en PDF — le navigateur fait le travail. */
export function PrintButton({ label = "Imprimer / PDF" }: { label?: string }) {
  return (
    <Button variant="outline" size="sm" iconLeft={<Printer size={15} />} onClick={() => window.print()} className="no-print">
      {label}
    </Button>
  );
}
