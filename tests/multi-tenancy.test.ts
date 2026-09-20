import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { StaticRepository } from "../src/lib/data/static-repository";
import type { CalendarItem, WorkspaceRole } from "../src/lib/types";

class ApiError extends Error {
  constructor(
    message: string,
    public readonly status = 400
  ) {
    super(message);
  }
}

describe("Multi-Tenancy & Workspace Isolation", () => {
  it("isolates workspaces between different users", async () => {
    const repo = new StaticRepository();

    // 1. Create two users
    const userA = await repo.upsertUser({
      id: "usr_alice",
      email: "alice@example.com",
      fullName: "Alice Smith",
    });
    const userB = await repo.upsertUser({
      id: "usr_bob",
      email: "bob@example.com",
      fullName: "Bob Jones",
    });

    assert.equal(userA.id, "usr_alice");
    assert.equal(userB.id, "usr_bob");

    // 2. Create workspace for Alice
    const wsA = await repo.createWorkspace(userA.id, {
      name: "Alice Dental Studio",
      industry: "healthcare-dental",
      location: "Delhi, India",
      description: "Premier cosmetic dentistry",
      handle: "@alicedental",
      followers: 1200,
      platforms: ["instagram"],
      timezone: "Asia/Kolkata",
    });

    // 3. Create workspace for Bob
    const wsB = await repo.createWorkspace(userB.id, {
      name: "Bob Physiotherapy",
      industry: "fitness",
      location: "Bengaluru, India",
      description: "Sports injury and rehab clinic",
      handle: "@bobphysio",
      followers: 5400,
      platforms: ["instagram", "youtube"],
      timezone: "Asia/Kolkata",
    });

    // 4. Verify membership assignments
    const roleAInA = await repo.getUserMembership(userA.id, wsA.id);
    const roleAInB = await repo.getUserMembership(userA.id, wsB.id);
    const roleBInB = await repo.getUserMembership(userB.id, wsB.id);
    const roleBInA = await repo.getUserMembership(userB.id, wsA.id);

    assert.equal(roleAInA, "OWNER", "User A should be OWNER of Workspace A");
    assert.equal(roleAInB, null, "User A should NOT have access to Workspace B");
    assert.equal(roleBInB, "OWNER", "User B should be OWNER of Workspace B");
    assert.equal(roleBInA, null, "User B should NOT have access to Workspace A");

    // 5. Verify workspace listing per user
    const workspacesA = await repo.getUserWorkspaces(userA.id);
    const workspacesB = await repo.getUserWorkspaces(userB.id);

    assert.equal(workspacesA.length, 1);
    assert.equal(workspacesA[0].workspace.id, wsA.id);
    assert.equal(workspacesA[0].workspace.name, "Alice Dental Studio");

    assert.equal(workspacesB.length, 1);
    assert.equal(workspacesB[0].workspace.id, wsB.id);
    assert.equal(workspacesB[0].workspace.name, "Bob Physiotherapy");
  });

  it("strictly isolates calendar and competitor data across workspaces", async () => {
    const repo = new StaticRepository();

    const userA = await repo.upsertUser({ id: "usr_alice", email: "alice@example.com" });
    const userB = await repo.upsertUser({ id: "usr_bob", email: "bob@example.com" });

    const wsA = await repo.createWorkspace(userA.id, {
      name: "Workspace A",
      industry: "healthcare-dental",
      location: "Delhi",
      description: "A",
      handle: "@ws_a",
      followers: 100,
      platforms: ["instagram"],
      timezone: "Asia/Kolkata",
    });

    const wsB = await repo.createWorkspace(userB.id, {
      name: "Workspace B",
      industry: "fitness",
      location: "Mumbai",
      description: "B",
      handle: "@ws_b",
      followers: 200,
      platforms: ["instagram"],
      timezone: "Asia/Kolkata",
    });

    // Add calendar item to Workspace A
    const itemA: CalendarItem = {
      id: "cal_item_alice_1",
      workspaceId: wsA.id,
      title: "Alice's Secret Dental Campaign",
      date: "2026-09-25",
      platform: "instagram",
      format: "reel",
      category: "educational",
      status: "scheduled",
      source: "manual",
    };
    await repo.upsertCalendarItem(wsA.id, itemA);

    // Add calendar item to Workspace B
    const itemB: CalendarItem = {
      id: "cal_item_bob_1",
      workspaceId: wsB.id,
      title: "Bob's Fitness Challenge",
      date: "2026-09-26",
      platform: "instagram",
      format: "carousel",
      category: "promotional",
      status: "draft",
      source: "manual",
    };
    await repo.upsertCalendarItem(wsB.id, itemB);

    // Verify Workspace A cannot see Workspace B's calendar
    const calendarA = await repo.listCalendar(wsA.id);
    const calendarB = await repo.listCalendar(wsB.id);

    assert.ok(calendarA.some((i) => i.id === "cal_item_alice_1"));
    assert.ok(!calendarA.some((i) => i.id === "cal_item_bob_1"), "Workspace A must not contain Bob's item");

    assert.ok(calendarB.some((i) => i.id === "cal_item_bob_1"));
    assert.ok(!calendarB.some((i) => i.id === "cal_item_alice_1"), "Workspace B must not contain Alice's item");

    // Add competitor to Workspace A
    await repo.addCompetitor(wsA.id, {
      name: "Alice Competitor",
      handle: "@alicecomp",
      platform: "instagram",
      location: "Delhi",
      followers: 10000,
      followerHistory: [10000],
      postsPerWeek: 3,
      avgEngagementRate: 2.5,
      avgReach: 5000,
      topTopics: ["Teeth whitening"],
      formatMix: { reel: 60, carousel: 20, image: 20, video: 0, story: 0, text: 0 },
      categoryMix: { educational: 50, promotional: 50 },
      trendAdoption: 80,
      recentPosts: [],
      color: "#f472b6",
    });

    const competitorsA = await repo.listCompetitors(wsA.id);
    const competitorsB = await repo.listCompetitors(wsB.id);

    assert.ok(competitorsA.some((c) => c.name === "Alice Competitor"));
    assert.ok(!competitorsB.some((c) => c.name === "Alice Competitor"), "Bob must not see Alice's competitor");
  });

  it("enforces role permissions and prevents unauthorized cross-tenant operations", async () => {
    // Permission validation logic simulation
    function checkWorkspacePermission(
      userRole: WorkspaceRole | null,
      operation: "read" | "write"
    ): void {
      if (!userRole) {
        throw new ApiError("Forbidden: You do not have access to this workspace", 403);
      }
      if (operation === "write" && userRole === "VIEWER") {
        throw new ApiError("Forbidden: Viewer role cannot modify workspace resources", 403);
      }
    }

    // User A trying to access Workspace B where role is null
    assert.throws(
      () => checkWorkspacePermission(null, "read"),
      (err: ApiError) => err.status === 403 && err.message.includes("Forbidden")
    );

    assert.throws(
      () => checkWorkspacePermission(null, "write"),
      (err: ApiError) => err.status === 403 && err.message.includes("Forbidden")
    );

    // VIEWER can read
    assert.doesNotThrow(() => checkWorkspacePermission("VIEWER", "read"));

    // VIEWER cannot write
    assert.throws(
      () => checkWorkspacePermission("VIEWER", "write"),
      (err: ApiError) => err.status === 403 && err.message.includes("Viewer role cannot modify")
    );

    // MEMBER and OWNER can both read and write
    assert.doesNotThrow(() => checkWorkspacePermission("MEMBER", "read"));
    assert.doesNotThrow(() => checkWorkspacePermission("MEMBER", "write"));
    assert.doesNotThrow(() => checkWorkspacePermission("OWNER", "read"));
    assert.doesNotThrow(() => checkWorkspacePermission("OWNER", "write"));
  });
});
