"use client";

import { setPassword } from "@/app/actions";
import { Field, SubmitButton, useServerForm } from "@/components/forms/field";
import { FormMessage } from "@/components/forms/form-message";
import { Input } from "@/components/ui/input";

export function SetPasswordForm({ userId }: { userId: string }) {
  const { state, pending, form } = useServerForm(setPassword, {});
  return (
    <form {...form} className="grid gap-4">
      <FormMessage state={state.errors?.userId ? { message: state.errors.userId } : state} />
      <input type="hidden" name="userId" value={userId} />
      <Field id="password" label="Nueva contraseña" error={state.errors?.password} hint="Mínimo 12 caracteres. Entrégasela en persona y pídele que la cambie en Mi seguridad.">
        {/* La clave cambia después de guardar, así el campo queda vacío */}
        <Input key={state.ok ? state.message : "inicial"} id="password" name="password" type="password" autoComplete="new-password" />
      </Field>
      <div className="flex justify-end">
        <SubmitButton pending={pending}>Guardar contraseña</SubmitButton>
      </div>
    </form>
  );
}
