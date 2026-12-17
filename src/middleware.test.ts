import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { SESSION_COOKIE } from "@/lib/session-cookie";
import { middleware } from "./middleware";

const visit = (path: string, cookie?: string) => middleware(new NextRequest(`https://taller.test${path}`, cookie ? { headers: { cookie } } : undefined));

describe("primera barrera", () => {
  it("sin sesión, todo lleva al ingreso", () => {
    for (const path of ["/", "/dashboard", "/clients/abc", "/security"]) expect(visit(path).headers.get("location")).toBe("https://taller.test/login");
    expect(visit("/login").headers.get("location")).toBeNull();
  });

  it("solo permite scripts con el pase de esa respuesta, y el pase cambia siempre", () => {
    const policy = () => visit("/dashboard", `${SESSION_COOKIE}=x`).headers.get("content-security-policy")!;
    const [a, b] = [policy(), policy()];
    expect(a).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
    expect(a.split("script-src")[1].split(";")[0]).not.toContain("unsafe-inline");
    expect(a).toContain("frame-ancestors 'none'");
    expect(a).not.toBe(b);
  });
});
