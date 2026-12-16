/**
 * The version this server runs, such as v2026-12-16_0: the day of the newest push to main it
 * has, and how many pushes to main came before that one on the same day. scripts/version.sh
 * works it out and explains the rest.
 *
 * A build carries it as a constant. The dev server asks git each time, because its checkout
 * changes under it while it runs.
 */
import { createServerFn } from "@tanstack/react-start";

declare const __VERSION__: string | undefined;

export async function serverVersion(): Promise<string> {
  if (!import.meta.env.DEV) return typeof __VERSION__ === "undefined" ? "unversioned" : __VERSION__;
  const { execFile } = await import("node:child_process");
  return new Promise((resolve) => {
    execFile("bash", ["scripts/version.sh"], (error, stdout) =>
      resolve(error ? "unversioned" : stdout.trim()),
    );
  });
}

export const getVersion = createServerFn({ method: "GET" }).handler(() => serverVersion());
