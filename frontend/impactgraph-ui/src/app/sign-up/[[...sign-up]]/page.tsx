import { SignUp } from "@clerk/nextjs";
import AuthShell from "../../auth-shell";

export default function SignUpPage() {
  return (
    <AuthShell mode="sign-up">
      <SignUp />
    </AuthShell>
  );
}