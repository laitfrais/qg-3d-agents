"use client";

import { Toaster as Sonner } from "sonner";

export function Toaster() {
  return (
    <Sonner
      theme="dark"
      position="top-center"
      // Below the phone top bar.
      mobileOffset={{ top: "var(--qg-top)" }}
      toastOptions={{
        className: "border border-white/10 bg-[#121a2b] text-[#e8eef8]",
      }}
    />
  );
}
