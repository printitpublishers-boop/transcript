import { redirect } from "next/navigation";
import { createSession, getSession, verifyLogin } from "@/lib/auth";

async function login(formData: FormData) {
  "use server";
  const code = String(formData.get("institution") ?? "");
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const user = await verifyLogin(code, email, password);
  if (!user) redirect("/login?error=1");
  await createSession(user);
  redirect("/dashboard");
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  if (await getSession()) redirect("/dashboard");
  const { error } = await searchParams;
  return (
    <div className="login-wrap">
      <div className="card login-card">
        <h1>Campus Hub</h1>
        <p className="sub">Results Portal — sign in to your institution</p>
        {error && <p className="error">Invalid institution code, email or password.</p>}
        <form action={login}>
          <input name="institution" placeholder="Institution code (e.g. RCM)" required />
          <input name="email" type="email" placeholder="Email" required />
          <input name="password" type="password" placeholder="Password" required />
          <button style={{ width: "100%" }}>Sign in</button>
        </form>
        <p className="sub" style={{ marginTop: 14, fontSize: "0.8rem" }}>
          Each institution&apos;s data is fully isolated — your account only ever sees your own
          institution.
        </p>
      </div>
    </div>
  );
}
