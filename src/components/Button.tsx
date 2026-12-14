import { cva, type VariantProps } from "class-variance-authority";
import { forwardRef } from "react";
import { cn } from "~/lib/cn";

export const buttonVariants = cva(
  "dg-press inline-flex items-center justify-center gap-2 rounded-sm border text-[0.85rem]",
  {
    variants: {
      variant: {
        primary: "bg-accent text-on-accent border-transparent hover:brightness-110",
        secondary: "bg-surface border-line text-ink-2 hover:border-line-strong hover:text-ink",
        ghost: "bg-transparent border-line text-ink-2 hover:border-line-strong hover:text-ink-2",
        danger: "bg-transparent border-line text-ink-3 hover:text-anime hover:border-anime/40",
        accent: "bg-transparent border-accent/30 text-accent hover:border-accent/60",
      },
      size: {
        default: "px-4 py-2",
        compact: "px-3 py-1 text-[0.75rem]",
      },
    },
    defaultVariants: { variant: "primary", size: "default" },
  },
);

export type ButtonProps = React.ComponentProps<"button"> & VariantProps<typeof buttonVariants>;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      {...props}
      className={cn(buttonVariants({ variant, size }), className)}
    />
  ),
);
