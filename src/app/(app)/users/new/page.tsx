import { BackLink } from "@/components/layout/back-link";
import { NoAccess } from "@/components/layout/no-access";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { UserForm } from "@/components/users/user-form";
import { userWithAccess } from "@/lib/session";

export const metadata = { title: "Nuevo usuario · DieselPro" };

export default async function NewUserPage() {
  if (!(await userWithAccess("users"))) return <NoAccess />;
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <BackLink href="/users">Usuarios y roles</BackLink>
      <PageHeader title="Nuevo usuario" description="Al crearlo, la siguiente pantalla te deja asignarle la contraseña." />
      <Card>
        <CardContent className="p-6">
          <UserForm />
        </CardContent>
      </Card>
    </div>
  );
}
