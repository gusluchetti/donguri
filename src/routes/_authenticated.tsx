import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated")({
  beforeLoad: ({ context, location }) => {
    if (!context.auth) throw redirect({ to: "/login", search: { to: location.href } });
  },
  component: Outlet,
});
