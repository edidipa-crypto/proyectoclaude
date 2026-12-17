"use client";

import { changeMyPassword, confirmTwoFactor, disableTwoFactor, startTwoFactor, type TwoFactorState } from "@/app/actions";
import { Field, SubmitButton, useServerForm } from "@/components/forms/field";
import { FormMessage } from "@/components/forms/form-message";
import { Input } from "@/components/ui/input";

export function ChangePasswordForm() {
  const { state, pending, form } = useServerForm(changeMyPassword, {});
  return (
    <form key={state.ok ? "listo" : "editando"} {...form} className="grid gap-4">
      <FormMessage state={state} />
      <Field id="current" label="Contraseña actual" error={state.errors?.current}>
        <Input id="current" name="current" type="password" autoComplete="current-password" />
      </Field>
      <Field id="password" label="Contraseña nueva" error={state.errors?.password} hint="Mínimo 12 caracteres. Una frase de tres o cuatro palabras sirve muy bien.">
        <Input id="password" name="password" type="password" autoComplete="new-password" />
      </Field>
      <Field id="repeat" label="Repite la contraseña nueva" error={state.errors?.repeat}>
        <Input id="repeat" name="repeat" type="password" autoComplete="new-password" />
      </Field>
      <div className="flex justify-end">
        <SubmitButton pending={pending}>Cambiar contraseña</SubmitButton>
      </div>
    </form>
  );
}

export function EnableTwoFactor() {
  const start = useServerForm<TwoFactorState>(startTwoFactor, {});
  const confirm = useServerForm(confirmTwoFactor, {});
  const setup = start.state.setup;

  if (!setup) {
    return (
      <form {...start.form} className="grid gap-4">
        <FormMessage state={start.state} />
        <p className="text-sm text-muted-foreground">
          Además de la contraseña, al entrar se pedirá un código que solo aparece en tu celular. Aunque alguien descubra tu contraseña, no podrá entrar. Antes de empezar, instala{" "}
          <strong>Google Authenticator</strong> en tu celular.
        </p>
        <Field id="current2fa" label="Contraseña actual" error={start.state.errors?.current}>
          <Input id="current2fa" name="current" type="password" autoComplete="current-password" />
        </Field>
        <div className="flex justify-end">
          <SubmitButton pending={start.pending} busy="Preparando…">
            Empezar a activarla
          </SubmitButton>
        </div>
      </form>
    );
  }

  return (
    <form {...confirm.form} className="grid gap-4">
      <FormMessage state={confirm.state} />
      <ol className="list-decimal space-y-2 pl-5 text-sm">
        <li>Abre Google Authenticator, toca el signo + y elige &quot;Escanear un código QR&quot;.</li>
        <li>Apunta la cámara a este cuadro:</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element -- imagen generada en el servidor, no hay archivo que optimizar */}
      <img src={setup.qr} alt="Código QR para la aplicación de autenticación" width={220} height={220} className="mx-auto rounded bg-white p-2" />
      <p className="text-xs text-muted-foreground">
        ¿No puedes escanearlo? Escribe esta clave en la aplicación: <span className="break-all font-mono">{setup.secret.match(/.{1,4}/g)?.join(" ")}</span>. Guárdala también en papel, en un lugar seguro: sirve para
        recuperar el acceso si pierdes el celular.
      </p>
      <input type="hidden" name="sealed" value={setup.sealed} />
      <Field id="code" label="Código de 6 dígitos que muestra la aplicación" error={confirm.state.errors?.code}>
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} />
      </Field>
      <div className="flex justify-end">
        <SubmitButton pending={confirm.pending}>Activar</SubmitButton>
      </div>
    </form>
  );
}

export function DisableTwoFactor() {
  const { state, pending, form } = useServerForm(disableTwoFactor, {});
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground">Desactivarla o cambiar de celular</summary>
      <form {...form} className="mt-4 grid gap-4">
        <FormMessage state={state} />
        <Field id="current2fa" label="Contraseña actual" error={state.errors?.current}>
          <Input id="current2fa" name="current" type="password" autoComplete="current-password" />
        </Field>
        <Field id="code" label="Código de 6 dígitos" error={state.errors?.code}>
          <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} />
        </Field>
        <div className="flex justify-end">
          <SubmitButton pending={pending}>Desactivar</SubmitButton>
        </div>
      </form>
    </details>
  );
}
