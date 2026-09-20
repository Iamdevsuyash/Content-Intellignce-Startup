"use client";

import { useActionState } from "react";
import { Building2, MapPin, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Logo } from "@/components/shared/logo";
import { createWorkspaceAction, type AuthActionResult } from "@/lib/auth/actions";
import { INDUSTRIES, PLATFORMS, PLATFORM_META, type User } from "@/lib/types";

const initialState: AuthActionResult = {};

interface OnboardingFormProps {
  user: User;
}

export function OnboardingForm({ user }: OnboardingFormProps) {
  const [state, formAction, isPending] = useActionState(createWorkspaceAction, initialState);

  return (
    <Card className="border-border/60 shadow-xl">
      <CardHeader className="text-center">
        <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Logo className="size-8" />
        </div>
        <CardTitle className="text-2xl font-bold">Set up your business</CardTitle>
        <CardDescription>
          Hi {user.fullName || user.email}! Tell us about your business so Sitare can calibrate AI
          recommendations and content intelligence specifically for your brand.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form action={formAction} className="space-y-5">
          {state?.error && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              {state.error}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="name">Business / Clinic Name</Label>
            <div className="relative">
              <Building2 className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input
                id="name"
                name="name"
                placeholder="e.g. Apex Dental Studio"
                required
                className="pl-9"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="industry">Industry</Label>
              <select
                id="industry"
                name="industry"
                defaultValue="healthcare-clinic"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                {INDUSTRIES.map((ind) => (
                  <option key={ind.value} value={ind.value}>
                    {ind.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="location">Location / City</Label>
              <div className="relative">
                <MapPin className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input
                  id="location"
                  name="location"
                  placeholder="e.g. Mumbai, India"
                  defaultValue="India"
                  required
                  className="pl-9"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="handle">Primary Social Handle</Label>
            <div className="relative">
              <span className="absolute left-3 top-2.5 text-xs text-muted-foreground">@</span>
              <Input
                id="handle"
                name="handle"
                placeholder="apexdental"
                required
                className="pl-7"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Target Platforms</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PLATFORMS.map((platform) => {
                const meta = PLATFORM_META[platform];
                return (
                  <label
                    key={platform}
                    className="flex cursor-pointer items-center gap-2 rounded-md border border-border/70 p-2.5 text-xs transition-colors hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                  >
                    <input
                      type="checkbox"
                      name="platforms"
                      value={platform}
                      defaultChecked={platform === "instagram" || platform === "youtube"}
                      className="rounded border-input text-primary focus:ring-primary"
                    />
                    <span className="font-medium">{meta.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Business Overview & Specialties</Label>
            <Textarea
              id="description"
              name="description"
              placeholder="What services do you offer? Who is your ideal patient or customer? What is your specialty?"
              rows={3}
            />
          </div>

          <Button type="submit" className="w-full gap-2" disabled={isPending}>
            <Sparkles className="size-4" />
            {isPending ? "Creating your workspace…" : "Launch Workspace"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
