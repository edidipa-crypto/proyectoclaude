import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE } from "@/lib/session-cookie";

// ---------------------------------------------------------------------------
// Primera barrera, antes de cualquier página:
//  1. Sin cookie de sesión solo se puede ver /login. (Si la cookie es auténtica y qué
//     permisos tiene lo decide cada página en el servidor; esto no lo reemplaza.)
//  2. Política de contenido: el navegador solo ejecuta scripts con el pase de un solo
//     uso de esta respuesta, así que un texto malicioso guardado en un cliente o una OT
//     no puede ejecutarse.
//  3. Opcional: si DEMO_PASSWORD está definida, el navegador pide además esa clave.
// ---------------------------------------------------------------------------

function contentSecurityPolicy(nonce: string) {
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'", // gráficos y menús ponen estilos en línea
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "worker-src 'self' blob:", // lectura de archivos de Excel
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function middleware(request: NextRequest) {
  const password = process.env.DEMO_PASSWORD;
  if (password && !validBasicAuth(request, password)) {
    return new NextResponse("Se requiere usuario y clave", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="DieselPro", charset="UTF-8"' },
    });
  }

  if (!request.cookies.has(SESSION_COOKIE) && request.nextUrl.pathname !== "/login") {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce);
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp); // Next lo lee para marcar sus propios scripts
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

function validBasicAuth(request: NextRequest, password: string) {
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Basic ")) return false;
  try {
    const [user, ...rest] = atob(header.slice(6)).split(":");
    return user === (process.env.DEMO_USER ?? "dieselpro") && rest.join(":") === password;
  } catch {
    return false;
  }
}

export const config = {
  // Todo menos las API (tienen su propio secreto) y los archivos estáticos.
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|plantillas/).*)"],
};
