import type { TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "min-h-16 w-full resize-none rounded-lg border border-white/12 bg-black/30 px-3 py-2 text-sm text-[#e8eef8] outline-none placeholder:text-[#93a4bd] focus:border-[#7c3aed]/70",
        className,
      )}
      {...props}
    />
  );
}
