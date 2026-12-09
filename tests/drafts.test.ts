import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { PgDialect } from "drizzle-orm/pg-core";
import { defaultBucket, parseBucket, activeBucket, bucketStatuses } from "@/lib/tasks/buckets";

const state = vi.hoisted(() => ({
  session: {} as Record<string, unknown>,
  /** What the stand-in database hands back for update / insert / select / delete. */
  rows: [{ id: "d1" }] as unknown[],
  statements: [] as string[],
}));

vi.mock("@/db/client", () => ({
  withTenant: async (_tenantId: string, fn: (tx: any) => Promise<unknown>) => {
    const dialect = new PgDialect();
    const chain = () => {
      const c: any = { from: () => c, where: () => c, limit: () => c, set: () => c, returning: () => c, values: () => c };
      c.then = (resolve: (r: unknown[]) => void) => resolve(state.rows);
      return c;
    };
    return fn({
      async execute(query: any) {
        state.statements.push(dialect.sqlToQuery(query).sql);
        return { rows: [{ n: 3 }] };
      },
      select: chain,
      insert: chain,
      update: chain,
      delete: chain,
    });
  },
}));
vi.mock("@/lib/auth/session", () => ({ requireSession: async () => state.session }));
vi.mock("@/lib/auth/data-scope", async () => {
  const { sql } = await import("drizzle-orm");
  return { usersInScopeSql: async () => sql`du.desk_id = 'desk'` };
});

function signIn(roles: string[], permissions: string[] = []) {
  state.session = { tenantId: "t", userId: "me", branchId: null, roles, permissions };
}
const req = (method: string, body?: unknown, url = "http://localhost/api/drafts") =>
  new NextRequest(url, { method, body: body ? JSON.stringify(body) : undefined });
const taskDraft = { kind: "task", title: "Call the client", payload: { form: { title: "Call the client" } } };

async function post(body: unknown) {
  const { POST } = await import("@/app/api/drafts/route");
  return (await POST(req("POST", body))).status;
}
const params = { params: Promise.resolve({ id: "d1" }) };

beforeEach(() => {
  state.rows = [{ id: "d1" }];
  state.statements.length = 0;
});

describe("saving a draft", () => {
  it("needs the right to create what the draft holds", async () => {
    signIn(["accounts"]); // may raise tasks, has no meeting rights
    expect(await post(taskDraft)).toBe(201);
    expect(await post({ ...taskDraft, kind: "meeting" })).toBe(403);
  });

  it("updates only the caller's own draft", async () => {
    signIn(["rm"]);
    expect(await post({ ...taskDraft, id: "5b0b8f5c-3a53-4c0e-9d0e-6a1c1d5d7a11" })).toBe(200);
    state.rows = []; // nothing of theirs matched: someone else's draft, or gone
    expect(await post({ ...taskDraft, id: "5b0b8f5c-3a53-4c0e-9d0e-6a1c1d5d7a11" })).toBe(404);
  });

  it("refuses a draft that is too large, and a bad kind", async () => {
    signIn(["rm"]);
    expect(await post({ ...taskDraft, payload: { blob: "x".repeat(100_001) } })).toBe(413);
    expect(await post({ ...taskDraft, kind: "lead" })).toBe(400);
  });

  it("stops one person hoarding drafts", async () => {
    signIn(["rm"]);
    state.rows = Array.from({ length: 100 }, (_, i) => ({ id: `d${i}` }));
    expect(await post(taskDraft)).toBe(409);
  });
});

describe("opening and discarding", () => {
  it("opens only the caller's own draft", async () => {
    const { GET } = await import("@/app/api/drafts/[id]/route");
    signIn(["rm"]);
    state.rows = [{ id: "d1", payload: {} }];
    expect((await GET(req("GET"), params)).status).toBe(200);
    state.rows = [];
    expect((await GET(req("GET"), params)).status).toBe(404);
  });

  it("lets a person discard theirs, and nobody else's but the owner's to discard", async () => {
    const { DELETE } = await import("@/app/api/drafts/[id]/route");
    signIn(["rm"]);
    expect((await DELETE(req("DELETE"), params)).status).toBe(200);
    state.rows = [];
    expect((await DELETE(req("DELETE"), params)).status).toBe(404);
    signIn(["owner"]);
    state.rows = [{ id: "d1" }];
    expect((await DELETE(req("DELETE"), params)).status).toBe(200);
  });
});

describe("who sees which drafts", () => {
  async function visibility(roles: string[]) {
    const { draftVisibilitySql } = await import("@/lib/drafts/access");
    signIn(roles);
    const q = await draftVisibilitySql({}, state.session as any);
    return new PgDialect().sqlToQuery(q).sql;
  }

  it("owner: everyone's", async () => {
    expect(await visibility(["owner"])).toBe("TRUE");
  });
  it("branch head: their own and their team's", async () => {
    const q = await visibility(["branch_head"]);
    expect(q).toContain("d.owner_user_id =");
    expect(q).toContain("du.desk_id");
  });
  it("anyone else: only their own", async () => {
    const q = await visibility(["rm"]);
    expect(q).toContain("d.owner_user_id =");
    expect(q).not.toContain("users du");
  });
});

describe("task list opens on All once a due date range is set", () => {
  it("keeps Open otherwise", () => {
    expect(defaultBucket({})).toBe("open");
    expect(defaultBucket({ due_from: "", due_to: "" })).toBe("open");
    expect(parseBucket(undefined)).toBe("open");
  });
  it("shows every status for the dates asked about", () => {
    expect(defaultBucket({ due_from: "2026-12-01", due_to: "2026-12-09" })).toBe("all");
    expect(defaultBucket({ due_to: "2026-12-09" })).toBe("all");
    expect(bucketStatuses(parseBucket(undefined, "all"))).toBeNull();
  });
  it("still honours a button the person clicked", () => {
    expect(parseBucket("open", "all")).toBe("open");
    expect(activeBucket("open", [], "", "all")).toBe("open");
    expect(activeBucket(undefined, [], "", "all")).toBe("all");
  });
});
