import { Link, type LinkComponentProps } from "@tanstack/react-router";
import { type ButtonLook, buttonClass } from "./Button";

export type LinkButtonProps = LinkComponentProps & ButtonLook;

/** A link that looks like a button, for an action that is a page change. */
export function LinkButton({ className, variant, size, icon, ...props }: LinkButtonProps) {
  return (
    <Link
      {...props}
      className={buttonClass({ variant, size, icon }, className as string | undefined)}
    />
  );
}
