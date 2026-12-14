import { forwardRef } from "react";
import { cn } from "~/lib/cn";

/** A one-line text field (src/parts.css). */
export const Field = forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type = "text", ...props }, ref) => (
    <input ref={ref} type={type} {...props} className={cn("field", className)} />
  ),
);

/** The same field with room for several lines. */
export function TextArea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea {...props} className={cn("field resize-y", className)} />;
}
