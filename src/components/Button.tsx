import { forwardRef } from "react";
import { cn } from "~/lib/cn";

/** How a button looks. `primary` is for the page's main action, and there is one per page. */
export type ButtonLook = {
  variant?: "primary";
  size?: "small";
  /** One icon and no words: the button is square. Give it a `title`. */
  icon?: boolean;
};

/** The button part's classes (src/parts.css), for anything pressable: a button or a link. */
export function buttonClass({ variant, size, icon }: ButtonLook, className?: string) {
  return cn(
    "btn",
    variant === "primary" && "btn-primary",
    size === "small" && "btn-small",
    icon && "btn-icon",
    className,
  );
}

export type ButtonProps = React.ComponentProps<"button"> & ButtonLook;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, icon, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      {...props}
      className={buttonClass({ variant, size, icon }, className)}
    />
  ),
);
