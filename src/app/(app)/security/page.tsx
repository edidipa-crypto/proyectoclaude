import { ChangePasswordForm, DisableTwoFactor, EnableTwoFactor } from "@/components/auth/my-security";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Mi seguridad · DieselPro" };

export default async function SecurityPage() {
  const user = await requireUser();
  const active = Boolean(user.totpSecret);
  return (
    <>
      <PageHeader title="Mi seguridad" description={`Cómo entra ${user.name} a la plataforma. La sesión se cierra sola a las 12 horas.`} />
      <section className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <CardTitle>Verificación en dos pasos</CardTitle>
            {active ? <Badge variant="success">Activada</Badge> : <Badge variant="warning">Sin activar</Badge>}
          </CardHeader>
          <CardContent className="space-y-4">
            {active ? (
              <>
                <p className="text-sm text-muted-foreground">Al entrar se pide tu contraseña y el código de tu celular.</p>
                <DisableTwoFactor />
              </>
            ) : (
              <EnableTwoFactor />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Cambiar mi contraseña</CardTitle>
          </CardHeader>
          <CardContent>
            <ChangePasswordForm />
          </CardContent>
        </Card>
      </section>
    </>
  );
}
