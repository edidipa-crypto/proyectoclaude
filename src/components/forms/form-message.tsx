import { cn } from "@/lib/utils";

export function FormMessage({ state }: { state: { message?: string; ok?: boolean } }) {
  if (!state.message) return null;
  return (
    <p role={state.ok ? "status" : "alert"} className={cn("rounded-md p-3 text-sm", state.ok ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" : "bg-destructive/10 text-destructive")}>
      {state.message}
    </p>
  );
}
