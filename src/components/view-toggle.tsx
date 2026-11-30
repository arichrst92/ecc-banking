"use client";

import { useFormStatus } from "react-dom";
import { DollarSign, Globe } from "lucide-react";
import { Spinner } from "./loading-button";
import { toggleViewModeAction } from "@/app/(app)/view-mode-action";

/**
 * Toggle button untuk switch antara native currency dan USD display.
 * Dipasang di topbar / header. Cookie-based, persists cross-page.
 */
export function ViewToggle({ mode }: { mode: "native" | "usd" }) {
  return (
    <form action={toggleViewModeAction}>
      <SubmitButton mode={mode} />
    </form>
  );
}

function SubmitButton({ mode }: { mode: "native" | "usd" }) {
  const { pending } = useFormStatus();
  const isUSD = mode === "usd";
  return (
    <button
      type="submit"
      disabled={pending}
      title={
        isUSD
          ? "Sedang tampil dalam USD (konversi). Klik untuk kembali ke mata uang asli."
          : "Tampil dalam mata uang asli. Klik untuk konversi ke USD."
      }
      aria-busy={pending}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
        isUSD
          ? "grad-orange border-brand-600 hover:brightness-110"
          : "bg-white text-neutral-700 border-neutral-300 hover:border-brand-500 hover:text-brand-600"
      } disabled:opacity-60 disabled:cursor-not-allowed`}
    >
      {pending ? (
        <>
          <Spinner size={11} />
          <span>...</span>
        </>
      ) : isUSD ? (
        <>
          <DollarSign className="h-3.5 w-3.5" aria-hidden />
          <span>USD View</span>
        </>
      ) : (
        <>
          <Globe className="h-3.5 w-3.5" aria-hidden />
          <span>View in USD</span>
        </>
      )}
    </button>
  );
}
