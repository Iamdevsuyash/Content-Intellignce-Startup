/** Partner usage report: weekly buckets, the 2-of-3-weeks rule, internal accounts, anonymising, CSV safety, admin access. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isUsageAdmin, usageAdminEmails, usageTeamEmails } from "../src/lib/usage/admins";
import { parseUsageQuery, shapeUsage } from "../src/lib/usage/query";
import { USAGE_CSV_HEADER, anonymize, buildUsageReport, csvCell, usageCsv, type UsageRow } from "../src/lib/usage/report";

const asOf = new Date("2026-11-15T18:29:00Z");
const ws = (id: string, name: string, ownerEmail: string | null = `${id}@clinic.in`) => ({ id, name, industry: "Dental", location: "Lucknow", createdAt: "2026-10-20T05:00:00Z", ownerEmail, members: 2 });
const row = (workspaceId: string, kind: string, week: number, count: number, last = "2026-11-14T10:00:00Z"): UsageRow => ({ workspaceId, kind, week, count, last });

describe("buildUsageReport", () => {
  it("puts each week's counts in its own column, oldest first, and keeps older rows for the totals only", () => {
    const [w] = buildUsageReport({
      asOf,
      workspaces: [ws("a", "Dr A")],
      rows: [row("a", "post", 0, 3), row("a", "post", 2, 1), row("a", "asset", 3, 4), row("a", "post", 4, 9, "2026-09-01T00:00:00Z")],
      activeUsers: { a: 2 },
    });
    assert.deepEqual(w.weeks.map((x) => x.total), [4, 1, 0, 3], "22-28 days ago, 15-21, 8-14, last 7");
    assert.equal(w.totals.post, 13, "lifetime includes the older week");
    assert.equal(w.activeUsers28d, 2);
    assert.equal(w.lastActiveAt, "2026-11-14T10:00:00.000Z");
  });

  it("does not count finished posts twice in a week's total, but keeps them in the breakdown", () => {
    const [w] = buildUsageReport({ asOf, workspaces: [ws("a", "Dr A")], rows: [row("a", "post", 0, 3), row("a", "postDone", 0, 2), row("a", "outreach", 0, 1)], activeUsers: {} });
    assert.equal(w.weeks[3].total, 4);
    assert.equal(w.weeks[3].byKind.postDone, 2);
    assert.equal(w.totals.postDone, 2);
  });

  it("meets the rule with activity in 2 of the last 3 weeks, not 1, and a month-old week does not count", () => {
    const report = buildUsageReport({
      asOf,
      workspaces: [ws("two", "Two"), ws("one", "One"), ws("old", "Old")],
      rows: [row("two", "post", 0, 1), row("two", "contact", 2, 1), row("one", "post", 0, 5), row("old", "post", 3, 20)],
      activeUsers: {},
    });
    const by = Object.fromEntries(report.map((w) => [w.id, w]));
    assert.equal(by.two.activeWeeksOfLast3, 2);
    assert.equal(by.two.meetsRubric, true);
    assert.equal(by.one.meetsRubric, false);
    assert.equal(by.old.activeWeeksOfLast3, 0, "week 3 is outside the last three weeks");
  });

  it("ignores unknown kinds and zero counts, sorts newest activity first and never-active last", () => {
    const report = buildUsageReport({
      asOf,
      workspaces: [ws("never", "Never"), ws("early", "Early"), ws("late", "Late")],
      rows: [row("early", "post", 1, 1, "2026-11-02T00:00:00Z"), row("late", "post", 0, 1, "2026-11-14T00:00:00Z"), row("late", "mystery", 0, 50), row("never", "post", 0, 0)],
      activeUsers: {},
    });
    assert.deepEqual(report.map((w) => w.id), ["late", "early", "never"]);
    assert.equal(report[0].totals.post, 1);
    assert.equal(report[2].lastActiveAt, null);
  });

  it("flags the demo workspace and team-owned workspaces as internal, case-insensitively", () => {
    const report = buildUsageReport({
      asOf,
      workspaces: [ws("demo", "SmileCare"), ws("mine", "Test clinic", "Dev@Sitare.org"), ws("p", "Partner")],
      rows: [],
      activeUsers: {},
      demoWorkspaceId: "demo",
      teamEmails: ["dev@sitare.org"],
    });
    assert.deepEqual(report.filter((w) => w.internal).map((w) => w.id).sort(), ["demo", "mine"]);
    assert.deepEqual(shapeUsage(report, { anon: false, all: false }).map((w) => w.id), ["p"]);
    assert.equal(shapeUsage(report, { anon: false, all: true }).length, 3);
  });

  it("noEmail drops only the owner email and keeps names and figures; anon still wins", () => {
    const report = buildUsageReport({ asOf, workspaces: [ws("p", "Umang Derma", "owner@x.in")], rows: [row("p", "post", 0, 2)], activeUsers: {} });
    const [shown] = shapeUsage(report, { anon: false, all: false, noEmail: true });
    assert.equal(shown.name, "Umang Derma");
    assert.equal(shown.ownerEmail, null);
    assert.deepEqual(shown.weeks, report[0].weeks);
    assert.equal(shapeUsage(report, { anon: false, all: false })[0].ownerEmail, "owner@x.in");
    assert.equal(shapeUsage(report, { anon: true, all: false, noEmail: true })[0].name, "Partner A");
  });
});

describe("anonymize and CSV", () => {
  const report = buildUsageReport({ asOf, workspaces: [ws("a", "Dr Sharma, Dental"), ws("b", "=HYPERLINK(\"x\")")], rows: [row("a", "post", 0, 2), row("b", "post", 0, 1, "2026-11-10T00:00:00Z")], activeUsers: {} });

  it("replaces names, emails and city with Partner A, B, ...", () => {
    const anon = anonymize(report);
    assert.deepEqual(anon.map((w) => w.name), ["Partner A", "Partner B"]);
    assert.ok(anon.every((w) => w.ownerEmail === null && w.location === ""));
    assert.equal(anonymize(Array.from({ length: 27 }, () => report[0]))[26].name, "Partner AA");
  });

  it("writes one header and one line per workspace with matching columns", () => {
    const lines = usageCsv(report).trimEnd().split("\n");
    assert.equal(lines.length, 3);
    assert.equal(lines[0].split(",").length, USAGE_CSV_HEADER.length);
  });

  it("quotes commas and neutralises spreadsheet formulas in business names", () => {
    assert.equal(csvCell("Dr Sharma, Dental"), '"Dr Sharma, Dental"');
    assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
    assert.equal(csvCell("+91 98765"), "'+91 98765");
    assert.equal(csvCell(-3), "-3", "numbers stay numbers");
    assert.equal(csvCell(null), "");
  });
});

describe("parseUsageQuery", () => {
  const now = new Date("2026-11-10T09:00:00Z");
  it("reads asof as the end of that day in India and ignores bad or future dates", () => {
    assert.equal(parseUsageQuery({ asof: "2026-11-08" }, now).asOf.toISOString(), "2026-11-08T18:29:59.000Z");
    assert.equal(parseUsageQuery({ asof: "2026-11-30" }, now).asOf, now);
    assert.equal(parseUsageQuery({ asof: "soon" }, now).asOf, now);
    assert.equal(parseUsageQuery({}, now).asOfText, "");
  });
  it("reads the anon and all switches", () => {
    const q = parseUsageQuery({ anon: "1", all: ["1"] }, now);
    assert.deepEqual([q.anon, q.all], [true, true]);
    assert.deepEqual([parseUsageQuery({ anon: "yes" }, now).anon], [false]);
  });
});

describe("usage admin access", () => {
  it("is off unless emails are listed, and matches ignoring case and spaces", () => {
    assert.deepEqual(usageAdminEmails({}), []);
    const admins = usageAdminEmails({ USAGE_ADMIN_EMAILS: " Dev@Sitare.org , ,other@x.in " });
    assert.deepEqual(admins, ["dev@sitare.org", "other@x.in"]);
    assert.equal(isUsageAdmin({ email: "DEV@sitare.org" }, admins), true);
    assert.equal(isUsageAdmin({ email: "partner@clinic.in" }, admins), false);
    assert.equal(isUsageAdmin(null, admins), false);
    assert.equal(isUsageAdmin({ email: "dev@sitare.org" }, []), false);
  });

  it("flags team workspaces from USAGE_TEAM_EMAILS only, not from the admin list", () => {
    assert.deepEqual(usageTeamEmails({ USAGE_ADMIN_EMAILS: "dev@sitare.org" }), []);
    assert.deepEqual(usageTeamEmails({ USAGE_TEAM_EMAILS: " Test@X.in , " }), ["test@x.in"]);
  });
});
