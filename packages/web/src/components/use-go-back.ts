import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";

/** Goes back to the page before, or home when the app was opened on this one. */
export function useGoBack(): () => void {
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();

  return () => {
    if (canGoBack) {
      router.history.back();
    } else {
      void navigate({ to: "/" });
    }
  };
}
