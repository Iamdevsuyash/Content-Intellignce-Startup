/** Onboarding: step order, per-step validation, and the whole flow applied through a repository. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { StaticRepository } from "../src/lib/data/static-repository";
import { applyContact, applyDetails, applyDoctors, applyLook, applyOffering, currentStep, findInProgress, goBack, startOnboarding, updateBusiness } from "../src/lib/onboarding/apply";
import { BRAND_PALETTES } from "../src/lib/onboarding/palettes";
import {
  nextStep,
  normalizeIndianPhone,
  parseBusiness,
  parseContact,
  parseDoctorRows,
  parseDoctors,
  parseHoursRow,
  parseLook,
  parseOffering,
  previousStep,
  stepsFor,
} from "../src/lib/onboarding/steps";
import { isOnboarded } from "../src/lib/workspace/details";

function form(fields: Record<string, string | string[]>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const item of Array.isArray(v) ? v : [v]) fd.append(k, item);
  return fd;
}
function ok<T>(r: { ok: true; value: T } | { ok: false; error: string }): T {
  assert.equal(r.ok, true, r.ok ? "" : r.error);
  return (r as { ok: true; value: T }).value;
}

describe("Step order", () => {
  it("includes the doctor step only for healthcare", () => {
    assert.deepEqual(stepsFor("healthcare-skin"), ["business", "offering", "contact", "doctors", "look"]);
    assert.deepEqual(stepsFor("restaurant"), ["business", "offering", "contact", "look"]);
    assert.equal(nextStep("restaurant", "contact"), "look");
    assert.equal(nextStep("healthcare-physician", "contact"), "doctors");
    assert.equal(nextStep("restaurant", "look"), null);
    assert.equal(previousStep("restaurant", "look"), "contact");
    assert.equal(previousStep("restaurant", "business"), null);
  });
});

describe("Validation", () => {
  it("needs a business type, name and city, and keeps the locality optional", () => {
    assert.equal(parseBusiness(form({ industry: "healthcare-skin", name: "", city: "Lucknow" })).ok, false);
    assert.deepEqual(parseBusiness(form({ industry: "healthcare-skin", name: "Rao Clinic", city: "" })), { ok: false, error: "onboarding.business.cityRequired" });
    assert.deepEqual(parseBusiness(form({ industry: "nonsense", name: "X", city: "Y" })), { ok: false, error: "onboarding.business.kind" });
    assert.deepEqual(ok(parseBusiness(form({ industry: "healthcare-skin", name: "  Rao Clinic ", city: " Lucknow " }))), { industry: "healthcare-skin", name: "Rao Clinic", city: "Lucknow", locality: "" });
  });

  it("needs two services and removes duplicates", () => {
    assert.deepEqual(parseOffering(form({ services: ["Acne treatment"] })), { ok: false, error: "onboarding.offering.needServices" });
    const v = ok(parseOffering(form({ services: ["Acne treatment", "Acne treatment", "Hair fall consultation"], specialties: "Acne", goals: ["Be known in my area"] })));
    assert.deepEqual(v.services, ["Acne treatment", "Hair fall consultation"]);
    assert.deepEqual(v.audience, []);
  });

  it("reads Indian phone numbers however they are typed", () => {
    for (const p of ["98765 43210", "+91 98765-43210", "098765 43210", "919876543210", "9876543210"]) assert.equal(normalizeIndianPhone(p), "9876543210", p);
    for (const p of ["12345", "5876543210", "98765 4321", "hello"]) assert.equal(normalizeIndianPhone(p), null, p);
  });

  it("needs a phone or WhatsApp number and rejects a malformed one", () => {
    assert.deepEqual(parseContact(form({ phone: "", whatsapp: "" })), { ok: false, error: "onboarding.contact.phoneNeeded" });
    assert.deepEqual(parseContact(form({ phone: "12345" })), { ok: false, error: "onboarding.contact.phoneInvalid" });
    const v = ok(parseContact(form({ phone: "98765 43210", whatsapp: "", pincode: "226 010x", mapsUrl: "not a link", addressLine: " 12 Main Road " })));
    assert.deepEqual([v.phone, v.whatsapp, v.pincode, v.mapsUrl, v.addressLine], ["9876543210", "", "226010", "", "12 Main Road"]);
    assert.equal(ok(parseContact(form({ whatsapp: "9876511111", mapsUrl: "https://maps.app.goo.gl/abc" }))).mapsUrl, "https://maps.app.goo.gl/abc");
  });

  it("reads the Google review link only when the form has the field", () => {
    assert.equal("reviewUrl" in ok(parseContact(form({ phone: "9876543210" }))), false, "onboarding has no review field, so it leaves the saved link alone");
    assert.equal(ok(parseContact(form({ phone: "9876543210", reviewUrl: "https://g.page/r/abc/review" }))).reviewUrl, "https://g.page/r/abc/review");
    assert.equal(ok(parseContact(form({ phone: "9876543210", reviewUrl: "not a link" }))).reviewUrl, "");
    assert.equal(ok(parseContact(form({ phone: "9876543210", reviewUrl: "" }))).reviewUrl, "", "an emptied field clears it");
  });

  it("parses opening hours rows and drops bad ones", () => {
    assert.deepEqual(parseHoursRow("mon,tue,wed|10:00|19:00"), { days: ["mon", "tue", "wed"], open: "10:00", close: "19:00" });
    assert.deepEqual(parseHoursRow("sat,mon|09:00|13:30")?.days, ["mon", "sat"], "days come out in week order");
    for (const bad of ["", "mon|19:00|10:00", "mon|9am|5pm", "xyz|10:00|19:00", "|10:00|19:00"]) assert.equal(parseHoursRow(bad), null, bad);
    const v = ok(parseContact(form({ phone: "9876543210", hours: ["mon,tue|10:00|19:00", "garbage", "sun|10:00|13:00"] })));
    assert.equal(v.hours.length, 2);
  });

  it("needs a doctor's name, keeps the per-row details, and reads the two switches", () => {
    assert.deepEqual(parseDoctors(form({ doctorName: ["", "  "] })), { ok: false, error: "onboarding.doctors.needDoctor" });
    const v = ok(parseDoctors(form({ doctorName: ["Dr. Anita Rao", "", "Dr. Vikram Sen"], doctorQualification: ["MD (Dermatology)", "", "MBBS"], doctorRegistration: ["UPMC 1", "", "UPMC 2"], doctorShow: ["1", "1", "0"], aiMark: "on" })));
    assert.equal(v.doctors.length, 2);
    assert.deepEqual(v.doctors[0], { name: "Dr. Anita Rao", qualification: "MD (Dermatology)", registrationNo: "UPMC 1", showOnPosts: true });
    assert.equal(v.doctors[1].showOnPosts, false);
    assert.deepEqual([v.aiMark, v.doctorFooter], [true, false]);
  });

  it("accepts a palette, tone and language, and refuses anything else", () => {
    const v = ok(parseLook(form({ palette: "blue", tone: "friendly", language: "hi" })));
    assert.deepEqual(v.colors, BRAND_PALETTES.find((p) => p.id === "blue")!.colors);
    assert.equal(parseLook(form({ palette: "blue", tone: "urgent", language: "hi" })).ok, false);
    assert.equal(parseLook(form({ palette: "blue", tone: "friendly", language: "fr" })).ok, false);
    assert.deepEqual(ok(parseLook(form({ tone: "professional", language: "en", colors: ["#AA3300", "red"] }))).colors, ["#aa3300"]);
    assert.equal(ok(parseLook(form({ palette: "teal", tone: "friendly", language: "en", logoAssetId: "" }))).logoAssetId, null, "an empty logo field clears it");
    assert.equal("logoAssetId" in ok(parseLook(form({ palette: "teal", tone: "friendly", language: "en" }))), false, "an absent one leaves it alone");
  });
});

describe("Running the whole flow", () => {
  it("sets up a skin clinic, step by step, and finishes onboarded", async () => {
    const repo = new StaticRepository();
    let ws = await startOnboarding(repo, "usr_a", ok(parseBusiness(form({ industry: "healthcare-skin", name: "Rao Skin Clinic", city: "Lucknow", locality: "Gomti Nagar" }))), "hi");
    assert.equal(ws.location, "Gomti Nagar, Lucknow");
    assert.equal(ws.brand.language, "Hindi");
    assert.deepEqual(ws.platforms, ["instagram", "facebook"]);
    assert.deepEqual(ws.details.compliance, { ruleset: "nmc-india", aiMark: true, doctorFooter: true });
    assert.equal(currentStep(ws), "offering");
    assert.equal(isOnboarded(ws), false);
    assert.equal(findInProgress(await repo.getUserWorkspaces("usr_a"))?.id, ws.id);

    ws = await applyOffering(repo, ws, ok(parseOffering(form({ services: ["Acne treatment", "Hair fall consultation"], specialties: ["Acne and pimples", "Hair fall"], audience: "Women", goals: "Be known in my area" }))));
    assert.deepEqual(ws.brand.services, ["Acne treatment", "Hair fall consultation"]);
    assert.equal(ws.brand.targetAudience, "Women");
    assert.match(ws.description, /Skin & Hair clinic in Gomti Nagar, Lucknow\./);
    assert.equal(currentStep(ws), "contact");

    ws = await applyContact(repo, ws, ok(parseContact(form({ phone: "98765 43210", whatsapp: "9876511111", addressLine: "12 Main Road", pincode: "226010", hours: "mon,tue,wed,thu,fri,sat|10:00|19:00" }))));
    assert.equal(ws.details.contact.phone, "9876543210");
    assert.equal(ws.details.address.line, "12 Main Road");
    assert.equal(ws.details.address.city, "Lucknow", "earlier address fields survive");
    assert.equal(ws.details.hours.length, 1);
    assert.equal(currentStep(ws), "doctors");

    // A review link saved in Settings survives the onboarding contact step being saved again.
    ws = await repo.updateWorkspace(ws.id, { details: { ...ws.details, contact: { ...ws.details.contact, reviewUrl: "https://g.page/r/abc/review" } } });
    ws = await applyContact(repo, ws, ok(parseContact(form({ phone: "98765 43210", hours: "mon|10:00|19:00" }))));
    assert.equal(ws.details.contact.reviewUrl, "https://g.page/r/abc/review");

    ws = await applyDoctors(repo, ws, ok(parseDoctors(form({ doctorName: "Dr. Anita Rao", doctorQualification: "MD (Dermatology)", doctorRegistration: "UPMC 12345", doctorShow: "1", aiMark: "on", doctorFooter: "on" }))));
    assert.equal(ws.details.team.length, 1);
    assert.equal(ws.details.team[0].registrationNo, "UPMC 12345");
    assert.equal(currentStep(ws), "look");

    const doctorId = ws.details.team[0].id;
    ws = await applyDoctors(repo, ws, ok(parseDoctors(form({ doctorId, doctorName: "Dr. Anita Rao", doctorRegistration: "UPMC 12345", doctorShow: "1", aiMark: "on", doctorFooter: "on" }))));
    assert.equal(ws.details.team[0].id, doctorId, "saving again keeps the doctor's id");

    const at = new Date("2026-10-12T10:00:00Z");
    ws = await applyLook(repo, ws, ok(parseLook(form({ palette: "teal", tone: "friendly", language: "hi" }))), at);
    assert.deepEqual(ws.brand.colors, BRAND_PALETTES[0].colors);
    assert.equal(ws.brand.tone, "friendly");
    assert.equal(ws.details.onboarding.completedAt, at.toISOString());
    assert.equal(isOnboarded(ws), true);
    assert.equal(findInProgress(await repo.getUserWorkspaces("usr_a")), null);
  });

  it("skips the doctor step for a restaurant and uses its own defaults", async () => {
    const repo = new StaticRepository();
    let ws = await startOnboarding(repo, "usr_b", ok(parseBusiness(form({ industry: "restaurant", name: "Asha Sweets", city: "Pune" }))), "en");
    assert.deepEqual(ws.details.compliance, { ruleset: "none", aiMark: false, doctorFooter: false });
    assert.equal(ws.brand.tone, "friendly");
    ws = await applyOffering(repo, ws, ok(parseOffering(form({ services: ["Mithai", "Custom cakes"] }))));
    ws = await applyContact(repo, ws, ok(parseContact(form({ whatsapp: "9876543210" }))));
    assert.equal(currentStep(ws), "look", "contact goes straight to look and feel");
  });

  it("goes back a step without losing what was saved, and stops at the first", async () => {
    const repo = new StaticRepository();
    let ws = await startOnboarding(repo, "usr_c", ok(parseBusiness(form({ industry: "healthcare-physician", name: "Dr Sen Clinic", city: "Patna" }))), "en");
    ws = await applyOffering(repo, ws, ok(parseOffering(form({ services: ["General consultation", "Health check-up"] }))));
    assert.equal(currentStep(ws), "contact");
    ws = await goBack(repo, ws);
    assert.equal(currentStep(ws), "offering");
    assert.deepEqual(ws.brand.services, ["General consultation", "Health check-up"]);
    ws = await goBack(repo, ws);
    assert.equal(currentStep(ws), "business");
    assert.equal((await goBack(repo, ws)).details.onboarding.step, 1, "no step before the first");
  });

  it("only offers in-progress setup to the owner", async () => {
    const repo = new StaticRepository();
    const ws = await startOnboarding(repo, "usr_d", ok(parseBusiness(form({ industry: "restaurant", name: "X", city: "Y" }))), "en");
    assert.equal(findInProgress([{ role: "VIEWER", workspace: ws }]), null);
    assert.equal(findInProgress([{ role: "OWNER", workspace: ws }])?.id, ws.id);
  });
});

describe("Editing details later (Settings)", () => {
  it("saves contact, hours, doctors and switches without touching onboarding progress", async () => {
    const repo = new StaticRepository();
    let ws = await startOnboarding(repo, "usr_e", ok(parseBusiness(form({ industry: "healthcare-skin", name: "Rao Skin Clinic", city: "Lucknow" }))), "en");
    ws = await applyContact(repo, ws, ok(parseContact(form({ phone: "9876543210", hours: "mon|10:00|19:00" }))));
    ws = await applyDoctors(repo, ws, ok(parseDoctors(form({ doctorName: "Dr. Anita Rao", doctorRegistration: "UPMC 1", doctorShow: "1", aiMark: "on", doctorFooter: "on" }))));
    const step = ws.details.onboarding.step;
    const doctorId = ws.details.team[0].id;

    const edit = new FormData();
    for (const [k, v] of Object.entries({ phone: "98765 11111", whatsapp: "", addressLine: "5 New Road", hours: "mon,tue|09:00|17:00", doctorId, doctorName: "Dr. Anita Rao", doctorQualification: "MD", doctorRegistration: "UPMC 1", doctorShow: "1" })) edit.append(k, v);
    ws = await applyDetails(repo, ws, { contact: ok(parseContact(edit)), doctors: parseDoctorRows(edit), aiMark: false, doctorFooter: true });
    assert.equal(ws.details.contact.phone, "9876511111");
    assert.equal(ws.details.address.line, "5 New Road");
    assert.equal(ws.details.address.city, "Lucknow");
    assert.deepEqual(ws.details.hours, [{ days: ["mon", "tue"], open: "09:00", close: "17:00" }]);
    assert.equal(ws.details.team[0].id, doctorId);
    assert.equal(ws.details.team[0].qualification, "MD");
    assert.deepEqual(ws.details.compliance, { ruleset: "nmc-india", aiMark: false, doctorFooter: true }, "the ruleset stays; the switches follow the form");
    assert.equal(ws.details.onboarding.step, step, "progress is unchanged");
  });

  it("allows removing every doctor in Settings (onboarding still needs one)", () => {
    assert.deepEqual(parseDoctorRows(form({ doctorName: ["", " "] })), []);
    assert.equal(parseDoctors(form({ doctorName: "" })).ok, false);
  });
});

describe("Doctors keep their identity", () => {
  it("keeps each doctor's id and role when rows are removed or reordered", async () => {
    const repo = new StaticRepository();
    let ws = await startOnboarding(repo, "usr_f", ok(parseBusiness(form({ industry: "healthcare-skin", name: "Rao Skin Clinic", city: "Lucknow" }))), "en");
    ws = await applyDoctors(repo, ws, ok(parseDoctors(form({ doctorName: ["Dr. A", "Dr. B"], doctorRegistration: ["R1", "R2"], doctorShow: ["1", "1"], aiMark: "on", doctorFooter: "on" }))));
    const [a, b] = ws.details.team;
    ws = await repo.updateWorkspace(ws.id, { details: { team: [{ ...a, role: "Dermatologist" }, { ...b, role: "Trichologist" }] } });

    // Dr. A is removed in Settings; the form posts Dr. B's own id.
    const edit = form({ doctorId: b.id, doctorName: "Dr. B", doctorRegistration: "R2", doctorShow: "1" });
    ws = await applyDetails(repo, ws, { contact: ok(parseContact(edit, { requireReach: false })), doctors: parseDoctorRows(edit), aiMark: true, doctorFooter: true });
    assert.equal(ws.details.team.length, 1);
    assert.equal(ws.details.team[0].id, b.id);
    assert.equal(ws.details.team[0].role, "Trichologist", "B did not inherit A's role");

    // An id that is not one of the saved doctors (or is repeated) never reuses someone else's.
    const forged = form({ doctorId: ["nope", b.id, b.id], doctorName: ["New", "B again", "B twice"], doctorShow: ["1", "1", "1"] });
    const team = (await applyDetails(repo, ws, { contact: ok(parseContact(forged, { requireReach: false })), doctors: parseDoctorRows(forged), aiMark: true, doctorFooter: true })).details.team;
    assert.equal(new Set(team.map((t) => t.id)).size, 3, "ids stay unique");
    assert.equal(team[1].id, b.id);
    assert.notEqual(team[0].id, "nope");
  });
});

describe("Settings without a phone number", () => {
  it("lets a business with no number save its hours and doctors, but onboarding still asks for one", () => {
    assert.equal(parseContact(form({ hours: "mon|10:00|19:00" })).ok, false);
    const v = ok(parseContact(form({ hours: "mon|10:00|19:00" }), { requireReach: false }));
    assert.equal(v.phone, "");
    assert.equal(v.hours.length, 1);
    assert.equal(parseContact(form({ phone: "12345" }), { requireReach: false }).ok, false, "a malformed number is still refused");
  });
});

describe("Changing the kind of business", () => {
  it("moves the advertising rules and clears what depended on the old kind", async () => {
    const repo = new StaticRepository();
    let ws = await startOnboarding(repo, "usr_g", ok(parseBusiness(form({ industry: "healthcare-skin", name: "Rao Clinic", city: "Lucknow" }))), "en");
    ws = await applyOffering(repo, ws, ok(parseOffering(form({ services: ["Acne treatment", "Chemical peels"], specialties: "Acne", audience: "Women" }))));
    assert.equal(ws.details.compliance.ruleset, "nmc-india");

    ws = await updateBusiness(repo, ws, ok(parseBusiness(form({ industry: "fitness", name: "Rao Fitness", city: "Lucknow" }))));
    assert.equal(ws.industry, "fitness");
    assert.deepEqual(ws.details.compliance, { ruleset: "none", aiMark: false, doctorFooter: false }, "a gym is not under medical advertising rules");
    assert.deepEqual([ws.brand.services, ws.details.specialties, ws.brand.targetAudience], [[], [], ""]);
    assert.equal(ws.brand.tone, "friendly");
    assert.equal(currentStep(ws), "offering");

    ws = await updateBusiness(repo, ws, ok(parseBusiness(form({ industry: "healthcare-physician", name: "Rao Clinic", city: "Lucknow" }))));
    assert.equal(ws.details.compliance.ruleset, "nmc-india");
    assert.equal(ws.brand.tone, "educational");
  });

  it("keeps a doctor's own switches when the change stays within clinics, and everything when nothing changed", async () => {
    const repo = new StaticRepository();
    let ws = await startOnboarding(repo, "usr_h", ok(parseBusiness(form({ industry: "healthcare-skin", name: "Rao Clinic", city: "Lucknow" }))), "en");
    ws = await repo.updateWorkspace(ws.id, { brand: { services: ["Acne treatment"] }, details: { compliance: { ruleset: "nmc-india", aiMark: false, doctorFooter: true } } });
    ws = await updateBusiness(repo, ws, ok(parseBusiness(form({ industry: "healthcare-skin", name: "Rao Clinic Lucknow", city: "Lucknow" }))));
    assert.deepEqual(ws.brand.services, ["Acne treatment"], "same kind of business: suggestions stay");
    ws = await updateBusiness(repo, ws, ok(parseBusiness(form({ industry: "healthcare-physician", name: "Rao Clinic Lucknow", city: "Lucknow" }))));
    assert.deepEqual(ws.details.compliance, { ruleset: "nmc-india", aiMark: false, doctorFooter: true }, "clinic to clinic keeps the doctor's switches");
  });
});
