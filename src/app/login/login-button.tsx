"use client";

import { useFormStatus } from "react-dom";
import { Spinner } from "@/components/loading-button";

export function LoginSubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className="mt-2 w-full bg-brand-500 hover:bg-brand-600 text-white font-semibold py-2.5 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
    >
      {pending ? (
        <>
          <Spinner size={16} />
          <span>Memverifikasi...</span>
        </>
      ) : (
        "Masuk"
      )}
    </button>
  );
}
