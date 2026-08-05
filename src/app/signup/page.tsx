import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";

export const metadata = { title: "Crear cuenta · AI Notes" };

export default function SignupPage() {
  return (
    <main className="flex flex-1 items-center justify-center">
      <Suspense>
        <AuthForm mode="signup" />
      </Suspense>
    </main>
  );
}
