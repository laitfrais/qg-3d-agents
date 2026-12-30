import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c3aed]/70 disabled:pointer-events-none disabled:opacity-40 mobile:min-h-11 mobile:min-w-11",
  {
    variants: {
      variant: {
        default: "bg-[#7c3aed] text-white hover:bg-[#6d28d9]",
        secondary: "bg-white/8 text-[#e8eef8] hover:bg-white/14",
        outline: "border border-white/15 bg-white/5 text-[#e8eef8] hover:bg-white/10",
        ghost: "text-[#c5d2e6] hover:bg-white/8 hover:text-white",
        danger: "bg-[#9f1239] text-white hover:bg-[#881337]",
        success: "bg-[#166534] text-white hover:bg-[#14532d]",
        accent: "bg-[#818cf8] text-[#0b1020] hover:bg-[#a5b4fc]",
      },
      size: {
        default: "h-9 px-3",
        sm: "h-8 px-2.5 text-xs",
        icon: "h-8 w-8",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
