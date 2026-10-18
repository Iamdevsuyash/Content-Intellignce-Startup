/**
 * Applies each onboarding step to the workspace through the repository. Every function returns the
 * updated workspace and moves `details.onboarding.step` to the next step, so closing the browser
 * resumes where the owner stopped. Server-side, but free of Next.js so tests can drive it.
 */
import { randomUUID } from "node:crypto";
import { complianceAfterIndustryChange, complianceDefaults } from "@/lib/compliance";
import type { Repository } from "@/lib/data/repository";
import { getVertical } from "@/lib/verticals";
import { languageName } from "@/lib/workspace/language";
import { isOnboarded } from "@/lib/workspace/details";
import type { BusinessDetails, ContentLanguage, TeamMember, Workspace, WorkspaceRole } from "@/lib/types";
import {
  isHealthcare,
  nextStep,
  ONBOARDING_STEPS,
  previousStep,
  stepAt,
  stepNumber,
  type BusinessValues,
  type ContactValues,
  type DoctorRow,
  type DoctorsValues,
  type LookValues,
  type OfferingValues,
  type OnboardingStep,
} from "./steps";

/** The workspace this user is still setting up, if any (owners only). */
export function findInProgress(memberships: Array<{ role: WorkspaceRole; workspace: Workspace }>): Workspace | null {
  return memberships.find((m) => m.role === "OWNER" && !isOnboarded(m.workspace))?.workspace ?? null;
}

/** The step to show for a workspace in progress. */
export function currentStep(workspace: Workspace): OnboardingStep {
  return stepAt(workspace.details.onboarding.step) ?? "business";
}

const place = (locality: string, city: string) => [locality, city].filter(Boolean).join(", ");

/** Step 1: creates the workspace. */
export async function startOnboarding(repo: Repository, userId: string, v: BusinessValues, locale: ContentLanguage): Promise<Workspace> {
  const pack = getVertical(v.industry);
  const where = place(v.locality, v.city);
  return repo.createWorkspace(userId, {
    name: v.name,
    industry: v.industry,
    location: where,
    description: `${pack.label.en} in ${where}.`,
    // No social handle is asked for: many local businesses have none yet.
    handle: "",
    followers: 0,
    platforms: pack.defaultPlatforms,
    timezone: "Asia/Kolkata",
    // New businesses start on Growth so the co-worker and customer assistant work from day one.
    plan: "growth",
    brand: { language: languageName(locale), tone: isHealthcare(v.industry) ? "educational" : "friendly" },
    details: {
      address: { line: "", locality: v.locality, city: v.city, state: "", pincode: "" },
      customerLanguages: [locale],
      compliance: complianceDefaults(v.industry),
      onboarding: { step: stepNumber(nextStep(v.industry, "business")!), completedAt: null },
    },
  });
}

/** Step 1 revisited: new name, place or kind of business. A different kind resets what depended on the old one. */
export async function updateBusiness(repo: Repository, workspace: Workspace, v: BusinessValues): Promise<Workspace> {
  const changedKind = v.industry !== workspace.industry;
  const rules = complianceAfterIndustryChange(workspace.details.compliance, workspace.industry, v.industry);
  return repo.updateWorkspace(workspace.id, {
    name: v.name,
    industry: v.industry,
    location: place(v.locality, v.city),
    // A different kind of business: the old suggestions and tone no longer apply.
    ...(changedKind ? { brand: { services: [], targetAudience: "", goals: [], tone: isHealthcare(v.industry) ? "educational" : "friendly" } } : {}),
    details: {
      address: { ...workspace.details.address, locality: v.locality, city: v.city },
      ...(changedKind ? { specialties: [] } : {}),
      ...(rules ? { compliance: rules } : {}),
      onboarding: { step: stepNumber(nextStep(v.industry, "business")!), completedAt: null },
    },
  });
}

function advance(workspace: Workspace, from: OnboardingStep): number {
  const next = nextStep(workspace.industry, from);
  return next ? stepNumber(next) : ONBOARDING_STEPS.length;
}

/** Step 2: what the business does and for whom. */
export async function applyOffering(repo: Repository, workspace: Workspace, v: OfferingValues): Promise<Workspace> {
  const pack = getVertical(workspace.industry);
  const where = place(workspace.details.address.locality, workspace.details.address.city) || workspace.location;
  const focus = v.specialties.slice(0, 4).join(", ");
  return repo.updateWorkspace(workspace.id, {
    description: `${pack.label.en} in ${where}.${focus ? ` ${focus}.` : ""}`,
    brand: { services: v.services, targetAudience: v.audience.join(", "), goals: v.goals },
    details: { specialties: v.specialties, onboarding: { step: advance(workspace, "offering"), completedAt: null } },
  });
}

/** Contact, address and opening hours as a details update (keeps the fields the form does not carry). */
function contactPatch(workspace: Workspace, v: ContactValues): Partial<BusinessDetails> {
  const { contact, address } = workspace.details;
  return {
    contact: { ...contact, phone: v.phone, whatsapp: v.whatsapp, mapsUrl: v.mapsUrl },
    address: { ...address, line: v.addressLine, pincode: v.pincode },
    hours: v.hours,
  };
}

/**
 * Doctors as team members. A row that carries the id of a saved doctor keeps that id and role (so
 * removing or reordering rows never hands one doctor another's identity); an unknown or missing id
 * makes a new doctor.
 */
function teamPatch(workspace: Workspace, doctors: DoctorRow[]): TeamMember[] {
  const saved = new Map(workspace.details.team.map((t) => [t.id, t]));
  const used = new Set<string>();
  return doctors.map((d) => {
    const previous = d.id && !used.has(d.id) ? saved.get(d.id) : undefined;
    let id = previous?.id;
    // A new doctor gets a random id, re-drawn if it ever matched one already saved or used in this save.
    while (!id || (!previous && (saved.has(id) || used.has(id)))) id = `doc_${randomUUID().slice(0, 12)}`;
    used.add(id);
    return { id, name: d.name, role: previous?.role ?? "", qualification: d.qualification, registrationNo: d.registrationNo, showOnPosts: d.showOnPosts };
  });
}

/** Step 3: contact and opening hours. */
export async function applyContact(repo: Repository, workspace: Workspace, v: ContactValues): Promise<Workspace> {
  return repo.updateWorkspace(workspace.id, { details: { ...contactPatch(workspace, v), onboarding: { step: advance(workspace, "contact"), completedAt: null } } });
}

/** Step 4 (healthcare): the doctors shown on posts, and the two marks the advertising rules call for. */
export async function applyDoctors(repo: Repository, workspace: Workspace, v: DoctorsValues): Promise<Workspace> {
  return repo.updateWorkspace(workspace.id, {
    details: {
      team: teamPatch(workspace, v.doctors),
      compliance: { ...workspace.details.compliance, aiMark: v.aiMark, doctorFooter: v.doctorFooter },
      onboarding: { step: advance(workspace, "doctors"), completedAt: null },
    },
  });
}

/** Settings: contact, hours, doctors and the two compliance switches, saved together. Onboarding progress is untouched. */
export async function applyDetails(repo: Repository, workspace: Workspace, v: { contact: ContactValues; doctors: DoctorRow[]; aiMark: boolean; doctorFooter: boolean }): Promise<Workspace> {
  return repo.updateWorkspace(workspace.id, {
    details: { ...contactPatch(workspace, v.contact), team: teamPatch(workspace, v.doctors), compliance: { ...workspace.details.compliance, aiMark: v.aiMark, doctorFooter: v.doctorFooter } },
  });
}

/** Step 5: brand look and post language. Completes onboarding. */
export async function applyLook(repo: Repository, workspace: Workspace, v: LookValues, now = new Date()): Promise<Workspace> {
  const others = workspace.details.customerLanguages.filter((l) => l !== v.language);
  return repo.updateWorkspace(workspace.id, {
    brand: { colors: v.colors, tone: v.tone, language: languageName(v.language), ...(v.logoAssetId !== undefined ? { logoAssetId: v.logoAssetId } : {}) },
    details: { customerLanguages: [v.language, ...others], onboarding: { step: ONBOARDING_STEPS.length, completedAt: now.toISOString() } },
  });
}

/** Back one step (a no-op on the first). */
export async function goBack(repo: Repository, workspace: Workspace): Promise<Workspace> {
  const previous = previousStep(workspace.industry, currentStep(workspace));
  if (!previous) return workspace;
  return repo.updateWorkspace(workspace.id, { details: { onboarding: { step: stepNumber(previous), completedAt: null } } });
}
