import { Outlet, createRootRoute } from "@tanstack/react-router";

import { LiveProvider } from "@/lib/live";

export const Route = createRootRoute({
  component: () => (
    <LiveProvider>
      <Outlet />
    </LiveProvider>
  ),
});
