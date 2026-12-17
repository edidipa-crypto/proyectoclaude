"use client";

import { signIn, type LoginState } from "@/app/actions";
import { Field, SubmitButton, useServerForm } from "@/components/forms/field";
import { Input } from "@/components/ui/input";

export function LoginForm() {
  const { state, pending, form } = useServerForm<LoginState>(signIn, {});
  return (
    <form {...form} className="grid gap-4">
      {state.message && (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {state.message}
        </p>
      )}
      {/* En el segundo paso siguen en el formulario (ocultos): el servidor vuelve a revisarlos */}
      <div className={state.needsCode ? "hidden" : "grid gap-4"}>
        <Field id="login" label="Usuario o correo">
          <Input id="login" name="login" autoComplete="username" autoCapitalize="none" required />
        </Field>
        <Field id="password" label="Contraseña">
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
      </div>
      {state.needsCode && (
        <Field id="code" label="Código de 6 dígitos" hint="Ábrelo en la aplicación de autenticación de tu celular.">
          <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus required />
        </Field>
      )}
      <SubmitButton pending={pending} busy="Verificando…">
        Entrar
      </SubmitButton>
    </form>
  );
}
