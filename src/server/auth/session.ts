import "server-only";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { env } from "@/server/config/env";
import { sessionKey } from "@/server/crypto";
import { users, type UserRow } from "@/server/users/repo";

export const SESSION_COOKIE = "ma_session";

interface SessionClaims {
  sub: string;
  sv: number;
}

export async function createSession(user: UserRow) {
  const hours = env().MONGOADMIN_SESSION_HOURS;
  const token = await new SignJWT({ sv: user.session_version })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${hours}h`)
    .sign(sessionKey());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env().isProd && process.env.MONGOADMIN_INSECURE_COOKIE !== "1",
    path: "/",
    maxAge: hours * 3600,
  });
}

export async function clearSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Current user from the session cookie, or null. Rejects disabled users and revoked sessions. */
export async function currentUser(): Promise<UserRow | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionKey(), { algorithms: ["HS256"] });
    const claims = payload as unknown as SessionClaims;
    const user = users.byId(claims.sub);
    if (!user || user.disabled || user.session_version !== claims.sv) return null;
    return user;
  } catch {
    return null;
  }
}
