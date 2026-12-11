import { type ClassValue, clsx } from "clsx";

/** Joins class names. It does not resolve clashing Tailwind classes: mark an override with `!`. */
export const cn = (...inputs: ClassValue[]) => clsx(inputs);
