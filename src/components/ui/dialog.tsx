"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Dialog({ ...props }: ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root {...props} />;
}

export function DialogContent({
  className,
  closeClassName,
  children,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & { closeClassName?: string }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm" />
      <DialogPrimitive.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 w-[min(560px,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/10 bg-[#0d1424]/90 p-4 text-[#e8eef8] shadow-2xl backdrop-blur-md",
          "mobile:bottom-[var(--qg-nav)] mobile:left-0 mobile:top-auto mobile:max-h-[var(--qg-sheet-h)] mobile:w-full mobile:translate-x-0 mobile:translate-y-0 mobile:overflow-y-auto mobile:overscroll-contain mobile:rounded-b-none mobile:rounded-t-3xl",
          className,
        )}
        {...props}
      >
        <span aria-hidden className="mx-auto mb-2 hidden h-1 w-10 rounded-full bg-white/30 mobile:block" />
        {children}
        <DialogPrimitive.Close
          aria-label="Fermer"
          className={cn(
            "absolute right-3 top-3 rounded-md p-1 text-[#93a4bd] hover:bg-white/8 hover:text-white mobile:right-2 mobile:flex mobile:h-11 mobile:w-11 mobile:items-center mobile:justify-center mobile:rounded-full mobile:bg-white/10 mobile:text-white",
            closeClassName,
          )}
        >
          <X className="h-4 w-4 mobile:h-5 mobile:w-5" />
          <span className="sr-only">Fermer</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("text-base font-semibold", className)} {...props} />;
}
