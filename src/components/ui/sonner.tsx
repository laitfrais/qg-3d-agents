"use client";

import { Toaster as Sonner } from "sonner";

export function Toaster() {
  return (
    <Sonner
      theme="dark"
      position="top-center"
      toastOptions={{
        className: "border border-white/10 bg-[#121a2b] text-[#e8eef8]",
      }}
    />
  );
}
