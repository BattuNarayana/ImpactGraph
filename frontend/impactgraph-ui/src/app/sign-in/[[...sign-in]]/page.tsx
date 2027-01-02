import { SignIn } from "@clerk/nextjs";
import AuthShell from "../../auth-shell";

export default function SignInPage() {
  return (
    <AuthShell mode="sign-in">
      <SignIn />
    </AuthShell>
  );
}