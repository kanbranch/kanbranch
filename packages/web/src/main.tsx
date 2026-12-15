import "./zod-config";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createQueryClient, sessionQuery } from "@/api/queries";
import { AppToaster } from "@/components/app-toaster";
import { createAppRouter } from "@/router";
import { refreshCustomTheme } from "@/settings/theme";
import "./index.css";

const rootElement = document.getElementById("root");
if (rootElement === null) {
  throw new Error("index.html has no #root element.");
}

refreshCustomTheme();

// The API answering 401 means the session ended elsewhere: sign in again, then come back.
const queryClient = createQueryClient(() => {
  queryClient.setQueryData(sessionQuery().queryKey, null);
  void router.navigate({ to: "/sign-in", search: { redirect: router.state.location.href } });
});
const router = createAppRouter(queryClient);

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <AppToaster />
    </QueryClientProvider>
  </StrictMode>,
);
