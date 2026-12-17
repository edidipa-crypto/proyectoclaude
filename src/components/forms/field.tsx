"use client";

import { startTransition, useActionState } from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * Formulario conectado a una acción del servidor. Se envía desde onSubmit porque React 19
 * borra los campos al terminar una acción, y tras un error la persona perdería lo escrito.
 * `validate` devuelve false para no enviar.
 */
export function useServerForm<S>(action: (prev: Awaited<S>, data: FormData) => S | Promise<S>, initial: Awaited<S>, validate?: (data: FormData) => boolean) {
  const [state, dispatch, pending] = useActionState(action, initial);
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (validate && !validate(data)) return;
    startTransition(() => dispatch(data));
  }
  return { state, pending, form: { action: dispatch, onSubmit } };
}

export function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** <select> nativo con el estilo de los inputs: funciona bien con FormData y en el celular. */
export function NativeSelect({ className, invalid, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select
      {...props}
      aria-invalid={invalid}
      className={cn(
        "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        invalid && "border-destructive",
        className,
      )}
    />
  );
}

export function SubmitButton({ children, pending: sending = false, busy = "Guardando…" }: { children: React.ReactNode; pending?: boolean; busy?: string }) {
  const pending = useFormStatus().pending || sending;
  return (
    <Button type="submit" disabled={pending}>
      {pending ? busy : children}
    </Button>
  );
}
