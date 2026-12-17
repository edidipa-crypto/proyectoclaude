"use client";

import { setPassword } from "@/app/actions";
import { Field, NativeSelect, SubmitButton, useServerForm } from "@/components/forms/field";
import { FormMessage } from "@/components/forms/form-message";
import { Input } from "@/components/ui/input";

export function SetPasswordForm({ users }: { users: { id: string; label: string }[] }) {
  const { state, pending, form } = useServerForm(setPassword, {});
  return (
    <form {...form} className="grid gap-4">
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="userId" label="Persona" error={state.errors?.userId}>
          <NativeSelect id="userId" name="userId" defaultValue="">
            <option value="">Elige…</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field id="password" label="Nueva contraseña" error={state.errors?.password} hint="Mínimo 12 caracteres. Entrégasela en persona y pídele que la cambie en Mi seguridad.">
          {/* La clave cambia después de guardar, así el campo queda vacío */}
          <Input key={state.ok ? state.message : "inicial"} id="password" name="password" type="password" autoComplete="new-password" />
        </Field>
      </div>
      <div className="flex justify-end">
        <SubmitButton pending={pending}>Guardar contraseña</SubmitButton>
      </div>
    </form>
  );
}
