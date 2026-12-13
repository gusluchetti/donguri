import { createMiddleware, createStart } from "@tanstack/react-start";
import { note } from "~/lib/request-log";

// Every server function tells the request log its name, and its error if it fails.
const named = createMiddleware({ type: "function" }).server(async ({ next, serverFnMeta }) => {
  note({ fn: serverFnMeta.name });
  try {
    return await next();
  } catch (error) {
    if (error instanceof Error) note({ error: error.message });
    throw error;
  }
});

export const startInstance = createStart(() => ({ functionMiddleware: [named] }));
