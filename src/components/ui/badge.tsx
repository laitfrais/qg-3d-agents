import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
  {
    variants: {
      variant: {
        default: "border-white/10 bg-white/8 text-[#e8eef8]",
        recube: "border-[#7c3aed]/40 bg-[#7c3aed]/20 text-[#ddd6fe]",
        vilaoui: "border-[#818cf8]/40 bg-[#818cf8]/15 text-[#c7d2fe]",
        warn: "border-[#f0b429]/40 bg-[#f0b429]/15 text-[#f8e7b0]",
        ok: "border-[#3ecf8e]/30 bg-[#3ecf8e]/12 text-[#86efac]",
        danger: "border-[#f07178]/40 bg-[#f07178]/12 text-[#fecdd3]",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export function Badge({
  className,
  variant,
  ...props
}: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
