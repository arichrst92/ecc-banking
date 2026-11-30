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
      className="mt-2 w-full btn-grad py-2.5 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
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
