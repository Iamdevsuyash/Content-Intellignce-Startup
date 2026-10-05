import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";
import { HOME_PATH } from "@/lib/features";
import { OnboardingForm } from "./onboarding-form";

export default async function OnboardingPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const repo = await getRepository();
  const memberships = await repo.getUserWorkspaces(user.id);
  if (memberships.length > 0) {
    redirect(HOME_PATH);
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-xl">
        <OnboardingForm user={user} />
      </div>
    </div>
  );
}
