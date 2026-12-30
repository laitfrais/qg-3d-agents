"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Sheet({ ...props }: ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root modal={false} {...props} />;
}

export function SheetContent({
  className,
  children,
  side = "right",
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & { side?: "right" | "left" }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Content
        className={cn(
          "pointer-events-auto fixed z-50 flex h-[min(78vh,720px)] w-[min(420px,calc(100%-1.5rem))] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d1424]/94 text-[#e8eef8] shadow-2xl backdrop-blur-sm",
          side === "right" ? "bottom-20 right-3 top-28" : "bottom-20 left-3 top-28",
          // Phones: a bottom sheet standing on the navigation bar.
          "mobile:inset-x-0 mobile:bottom-[var(--qg-nav)] mobile:top-auto mobile:h-[var(--qg-sheet-h)] mobile:w-full mobile:rounded-b-none mobile:rounded-t-3xl mobile:pt-3",
          className,
        )}
        {...props}
      >
        <span aria-hidden className="absolute left-1/2 top-1.5 hidden h-1 w-10 -translate-x-1/2 rounded-full bg-white/30 mobile:block" />
        {children}
        <DialogPrimitive.Close
          aria-label="Fermer"
          className="absolute right-3 top-3 rounded-md p-1 text-[#93a4bd] hover:bg-white/8 hover:text-white mobile:right-2 mobile:top-3 mobile:flex mobile:h-11 mobile:w-11 mobile:items-center mobile:justify-center mobile:rounded-full mobile:bg-white/10 mobile:text-white"
        >
          <X className="h-4 w-4 mobile:h-5 mobile:w-5" />
          <span className="sr-only">Fermer</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function SheetTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("text-sm font-semibold", className)} {...props} />;
}
