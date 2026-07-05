import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "./db";
import { getTenantDb } from "./tenant";

const COOKIE = "campushub_session";
const secret = () =>
  new TextEncoder().encode(process.env.AUTH_SECRET ?? "dev-only-secret-change-me");

export type SessionUser = {
  userId: string;
  institutionId: string;
  role: "ADMIN" | "STAFF" | "STUDENT";
  name: string;
  studentId?: string | null;
  institutionName: string;
  brandColor: string;
};

export async function createSession(user: SessionUser) {
  const token = await new SignJWT(user)
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("12h")
    .sign(secret());
  const jar = await cookies();
  jar.set(COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/" });
}

export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload as unknown as SessionUser;
  } catch {
    return null;
  }
}

export async function destroySession() {
  const jar = await cookies();
  jar.delete(COOKIE);
}

/** Guard for portal pages: returns session + tenant-scoped db or redirects to /login. */
export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  return { session, db: getTenantDb(session.institutionId) };
}

export async function requireRole(roles: Array<SessionUser["role"]>) {
  const ctx = await requireSession();
  if (!roles.includes(ctx.session.role)) redirect("/dashboard");
  return ctx;
}

/** Login: institution code + email + password. The institution code picks the tenant. */
export async function verifyLogin(institutionCode: string, email: string, password: string) {
  const bcrypt = (await import("bcryptjs")).default;
  const institution = await prisma.institution.findUnique({
    where: { code: institutionCode.trim().toUpperCase() },
  });
  if (!institution) return null;
  const user = await prisma.user.findUnique({
    where: {
      institutionId_email: { institutionId: institution.id, email: email.trim().toLowerCase() },
    },
  });
  if (!user) return null;
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return null;
  return {
    userId: user.id,
    institutionId: institution.id,
    role: user.role as SessionUser["role"],
    name: user.name,
    studentId: user.studentId,
    institutionName: institution.name,
    brandColor: institution.brandColor,
  } satisfies SessionUser;
}
