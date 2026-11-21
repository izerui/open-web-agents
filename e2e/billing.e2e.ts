import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, newUser, serverUp } from "./client";

const databaseUrl = process.env.OWA_E2E_DATABASE_URL;
if (databaseUrl && new URL(databaseUrl).pathname !== "/owa_test")
  throw new Error("Billing E2E requires owa_test");

describe.skipIf(!databaseUrl)("account credit ledger", () => {
  let admin: Client;
  let customer: Client;
  let other: Client;
  let accountId: string;
  let promotedId: string | undefined;
  const key = `manual-${Date.now()}`;
  async function db() {
    const mysql = await import("mysql2/promise");
    if (!databaseUrl) throw new Error("missing test database");
    return mysql.createConnection(databaseUrl);
  }
  beforeAll(async () => {
    if (!(await serverUp())) throw new Error("server unavailable");
    admin = await newUser("billing-admin", { credits: 0n });
    customer = await newUser("billing-customer", { credits: 0n });
    other = await newUser("billing-other", { credits: 0n });
    accountId = (await customer.get<{ user: { id: string } }>("/api/auth")).body.user.id;
    const current = (await admin.get<{ user: { id: string; role: string } }>("/api/auth")).body
      .user;
    if (current.role !== "admin") {
      promotedId = current.id;
      const connection = await db();
      try {
        await connection.execute("UPDATE users SET role = 'admin' WHERE id = ?", [promotedId]);
      } finally {
        await connection.end();
      }
    }
  });
  afterAll(async () => {
    const connection = await db();
    try {
      if (accountId) {
        await connection.execute("DELETE FROM billing_ledger WHERE account_id = ?", [accountId]);
        await connection.execute("DELETE FROM billing_wallets WHERE account_id = ?", [accountId]);
      }
      if (promotedId)
        await connection.execute("UPDATE users SET role = 'user' WHERE id = ?", [promotedId]);
    } finally {
      await connection.end();
    }
  });
  const payload = (credits = "25.125001") => ({ accountId, credits, reason: "E2E 人工发放" });
  it("requires an authenticated account and blocks cross-account reads and non-admin credits", async () => {
    expect((await new Client("anon").get("/api/billing")).status).toBe(401);
    expect((await other.get(`/api/billing?accountId=${accountId}`)).status).toBe(403);
    expect(
      (await customer.post("/api/billing/credits", payload(), { "Idempotency-Key": key })).status,
    ).toBe(403);
    const apiKey = (await admin.post<{ plaintext: string }>("/api/keys", { name: "no-billing" }))
      .body.plaintext;
    const api = new Client("billing-api");
    expect((await api.get("/api/billing", { "X-Api-Key": apiKey })).status).toBe(403);
    expect(
      (
        await api.post("/api/billing/credits", payload(), {
          "Idempotency-Key": key,
          "X-Api-Key": apiKey,
        })
      ).status,
    ).toBe(403);
  });
  it("付款方式:管理员填写、用户在充值页读到;非管理员改不了;超长拒绝;可清空", async () => {
    const url = "/api/billing/payment-instructions";
    const previous = (await admin.get<{ instructions: { text: string } | null }>(url)).body
      .instructions;
    try {
      expect((await new Client("anon").get(url)).status).toBe(401);
      expect((await customer.put(url, { text: "改不了" })).status).toBe(403);
      expect((await admin.put(url, { text: "字".repeat(2001) })).status).toBe(400);
      const saved = await admin.put<{ instructions: { text: string } }>(url, {
        text: "  对公账户:某某科技 6222 0000\n转账备注填订单号  ",
      });
      expect(saved.status).toBe(200);
      expect(saved.body.instructions.text).toBe("对公账户:某某科技 6222 0000\n转账备注填订单号");
      expect(
        (await customer.get<{ instructions: { text: string } }>(url)).body.instructions.text,
      ).toContain("转账备注填订单号");
      expect((await admin.put(url, { text: "" })).status).toBe(200);
      expect((await customer.get<{ instructions: null }>(url)).body.instructions).toBeNull();
    } finally {
      await admin.put(url, { text: previous?.text ?? "" });
    }
  });

  it("管理区待办数量只给管理员", async () => {
    expect((await customer.get("/api/admin/pending")).status).toBe(403);
    const r = await admin.get<{ orders: number }>("/api/admin/pending");
    expect(r.status).toBe(200);
    expect(typeof r.body.orders).toBe("number");
  });

  it("manual credit is exact and duplicate requests never double the balance", async () => {
    const first = await admin.post<{
      replayed: boolean;
      balance: { availableMicroCredits: string };
    }>("/api/billing/credits", payload(), { "Idempotency-Key": key });
    expect(first.status).toBe(201);
    expect(first.body.balance.availableMicroCredits).toBe("25125001");
    const replay = await admin.post<{ replayed: boolean }>("/api/billing/credits", payload(), {
      "Idempotency-Key": key,
    });
    expect(replay.status).toBe(200);
    expect(replay.body.replayed).toBe(true);
    expect(
      (await admin.post("/api/billing/credits", payload("99"), { "Idempotency-Key": key })).status,
    ).toBe(409);
    const statement = await customer.get<{
      balance: { availableMicroCredits: string; reservedMicroCredits: string };
      items: { kind: string; amountMicroCredits: string }[];
      paymentsConnected: boolean;
    }>("/api/billing");
    expect(statement.status).toBe(200);
    expect(statement.body.balance).toMatchObject({
      availableMicroCredits: "25125001",
      reservedMicroCredits: "0",
    });
    expect(statement.body.items).toHaveLength(1);
    expect(statement.body.items[0]).toMatchObject({
      kind: "credit",
      amountMicroCredits: "25125001",
    });
    expect(statement.body.paymentsConnected).toBe(false);
  });
  it("扣回、免除欠款、积分账目:只有管理员能用;扣回要说明、不能扣成负数、重放不重复扣", async () => {
    const otherId = (await other.get<{ user: { id: string } }>("/api/auth")).body.user.id;
    const k = `debit-${Date.now()}`;
    expect(
      (
        await admin.post(
          "/api/billing/credits",
          { accountId: otherId, credits: "10", reason: "E2E" },
          { "Idempotency-Key": `${k}-fund` },
        )
      ).status,
    ).toBe(201);
    const body = { accountId: otherId, credits: "3", reason: "误发" };
    expect((await other.post("/api/billing/debits", body, { "Idempotency-Key": k })).status).toBe(
      403,
    );
    expect(
      (
        await admin.post(
          "/api/billing/debits",
          { ...body, reason: " " },
          { "Idempotency-Key": `${k}-x` },
        )
      ).status,
    ).toBe(400);
    const first = await admin.post<{ balance: { availableMicroCredits: string } }>(
      "/api/billing/debits",
      body,
      { "Idempotency-Key": k },
    );
    expect(first.status).toBe(201);
    expect(first.body.balance.availableMicroCredits).toBe("7000000");
    const again = await admin.post<{ replayed: boolean }>("/api/billing/debits", body, {
      "Idempotency-Key": k,
    });
    expect(again.body.replayed).toBe(true);
    const over = await admin.post<{ code: string }>(
      "/api/billing/debits",
      { ...body, credits: "8" },
      { "Idempotency-Key": `${k}-over` },
    );
    expect(over.status).toBe(409);
    expect(over.body.code).toBe("insufficient_balance");

    const statement = await other.get<{
      balance: { availableMicroCredits: string };
      owedMicroCredits: string;
      account: { id: string; email: string };
      items: { kind: string; reason?: string }[];
    }>("/api/billing");
    expect(statement.body.balance.availableMicroCredits).toBe("7000000");
    expect(statement.body.owedMicroCredits).toBe("0");
    expect(statement.body.account.id).toBe(otherId);
    expect(statement.body.account.email).toMatch(/@example\.test$/);
    expect(statement.body.items.filter((e) => e.kind === "debit")).toHaveLength(1);

    // 没有欠款:免除返回 409;普通账号不能免除
    const none = await admin.post<{ code: string }>(
      "/api/billing/debts/waive",
      { accountId: otherId, reason: "测试" },
      { "Idempotency-Key": `none-${Date.now()}` },
    );
    expect(none.status).toBe(409);
    expect(none.body.code).toBe("no_debt");
    expect(
      (
        await other.post(
          "/api/billing/debts/waive",
          { accountId: otherId, reason: "x" },
          { "Idempotency-Key": `x-${Date.now()}` },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await admin.post(
          "/api/billing/debts/waive",
          { accountId: otherId, reason: "" },
          { "Idempotency-Key": `y-${Date.now()}` },
        )
      ).status,
    ).toBe(400);

    // 积分账目:管理员看得到本月的流入与扣回;普通账号 403;月数越界 400
    const overview = await admin.get<{
      months: { label: string; inflow: { manual: string }; debited: string }[];
      available: string;
      owed: string;
    }>("/api/admin/billing-ledger?months=3");
    expect(overview.status).toBe(200);
    expect(overview.body.months).toHaveLength(3);
    expect(BigInt(overview.body.months[0]?.debited ?? "0")).toBeGreaterThanOrEqual(3_000_000n);
    expect((await other.get("/api/admin/billing-ledger")).status).toBe(403);
    expect((await admin.get("/api/admin/billing-ledger?months=0")).status).toBe(400);
    expect((await admin.get("/api/admin/billing-ledger?months=25")).status).toBe(400);
  });
  it("免除欠款:要请求编号;同一编号重试不重复免、审计没写成时重试能补上;换了说明 409", async () => {
    const otherId = (await other.get<{ user: { id: string } }>("/api/auth")).body.user.id;
    const runId = `e2e-waive-${Date.now()}`;
    const connection = await db();
    try {
      // 造一笔欠款:运行超出冻结、余额不够补扣留下的 5 积分
      await connection.execute(
        "INSERT INTO run_charges (run_id, account_id, mode, reserved_micro, reservation_ids, charged_micro, owed_micro, state, incomplete, final_wait_settled, created_at) VALUES (?, ?, 'live', 0, '[]', 0, 5000000, 'provisional', 1, 0, NOW(3))",
        [runId, otherId],
      );
      const k = `waive-${Date.now()}`;
      const body = { accountId: otherId, reason: "平台故障" };
      expect((await admin.post("/api/billing/debts/waive", body)).status).toBe(400);
      expect(
        (await other.get<{ owedMicroCredits: string }>("/api/billing")).body.owedMicroCredits,
      ).toBe("5000000");
      const first = await admin.post<{
        runs: number;
        totalMicroCredits: string;
        replayed: boolean;
      }>("/api/billing/debts/waive", body, { "Idempotency-Key": k });
      expect(first.status).toBe(201);
      expect(first.body).toEqual({ runs: 1, totalMicroCredits: "5000000", replayed: false });
      expect(
        (await other.get<{ owedMicroCredits: string }>("/api/billing")).body.owedMicroCredits,
      ).toBe("0");

      const auditCount = async () => {
        const [rows] = (await connection.execute(
          "SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'billing.debt_waive' AND resource_id = ?",
          [otherId],
        )) as unknown as [{ n: number }[]];
        return Number(rows[0]?.n ?? 0);
      };
      expect(await auditCount()).toBe(1);
      // 模拟上次审计没写成:删掉它,同一编号重试 → 不重复免,审计补上且只有一条
      await connection.execute(
        "DELETE FROM audit_logs WHERE action = 'billing.debt_waive' AND resource_id = ?",
        [otherId],
      );
      const again = await admin.post<{
        runs: number;
        totalMicroCredits: string;
        replayed: boolean;
      }>("/api/billing/debts/waive", body, { "Idempotency-Key": k });
      expect(again.status).toBe(200);
      expect(again.body).toEqual({ runs: 1, totalMicroCredits: "5000000", replayed: true });
      expect(await auditCount()).toBe(1);
      await admin.post("/api/billing/debts/waive", body, { "Idempotency-Key": k });
      expect(await auditCount()).toBe(1);
      const ledger = await other.get<{ items: { kind: string }[] }>("/api/billing");
      expect(ledger.body.items.filter((e) => e.kind === "waive")).toHaveLength(1);

      const conflict = await admin.post<{ code: string }>(
        "/api/billing/debts/waive",
        { ...body, reason: "换个说法" },
        { "Idempotency-Key": k },
      );
      expect(conflict.status).toBe(409);
      expect(conflict.body.code).toBe("idempotency_conflict");
    } finally {
      await connection.end();
    }
  });
  it("账号查找:按邮箱模糊找(老账号也能找到);% _ 按字面匹配;只有管理员能用", async () => {
    type Found = { accounts: { id: string; email: string }[] };
    const me = (await customer.get<{ user: { id: string; email: string } }>("/api/auth")).body.user;
    const part = me.email.split("@")[0]?.slice(-12) ?? me.email;
    const hit = await admin.get<Found>(`/api/admin/accounts/lookup?q=${encodeURIComponent(part)}`);
    expect(hit.status).toBe(200);
    expect(hit.body.accounts.map((a) => a.id)).toContain(me.id);
    expect(
      (
        await admin.get<Found>(
          `/api/admin/accounts/lookup?q=${encodeURIComponent(part.toUpperCase())}`,
        )
      ).body.accounts.map((a) => a.id),
    ).toContain(me.id);
    // 通配符不当通配符用:% 不会匹配出所有账号
    expect((await admin.get<Found>("/api/admin/accounts/lookup?q=%25")).body.accounts).toEqual([]);
    const newest = await admin.get<Found>("/api/admin/accounts/lookup");
    expect(newest.body.accounts.length).toBeGreaterThan(0);
    expect(newest.body.accounts.length).toBeLessThanOrEqual(20);
    expect((await customer.get("/api/admin/accounts/lookup?q=a")).status).toBe(403);
    // 按 id 查一个(链接带账号 id 进来时显示邮箱)
    const byId = await admin.get<Found>(`/api/admin/accounts/lookup?id=${me.id}`);
    expect(byId.body.accounts).toEqual([expect.objectContaining({ id: me.id, email: me.email })]);
    // 账号管理页的列表同样在库里搜;合计按全平台算,不是按列出来的这一批
    const list = await admin.get<{
      accounts: { id: string }[];
      summary: { total: number; active: number };
    }>(`/api/admin/accounts?q=${encodeURIComponent(part)}`);
    expect(list.body.accounts.map((a) => a.id)).toContain(me.id);
    expect(list.body.summary.total).toBeGreaterThanOrEqual(list.body.accounts.length);
    expect(list.body.summary.active).toBeLessThanOrEqual(list.body.summary.total);
  });
  it("ledger cursors are scoped to the account and pagination does not repeat entries", async () => {
    expect(
      (
        await admin.post("/api/billing/credits", payload("0.000001"), {
          "Idempotency-Key": `${key}-2`,
        })
      ).status,
    ).toBe(201);
    type Page = { items: { id: string }[]; nextCursor?: string };
    const first = (await customer.get<Page>("/api/billing?limit=1")).body;
    expect(first.nextCursor).toBeTruthy();
    const next = (
      await customer.get<Page>(
        `/api/billing?limit=1&cursor=${encodeURIComponent(first.nextCursor ?? "")}`,
      )
    ).body;
    expect(next.items).toHaveLength(1);
    expect(first.items[0]?.id).not.toBe(next.items[0]?.id);
    expect(
      (await other.get(`/api/billing?cursor=${encodeURIComponent(first.nextCursor ?? "")}`)).status,
    ).toBe(400);
  });
});

describe.skipIf(!databaseUrl)("按邮箱批量发放积分", () => {
  let admin: Client;
  let promotedId: string | undefined;
  const people: { client: Client; id: string; email: string }[] = [];
  async function db() {
    const mysql = await import("mysql2/promise");
    if (!databaseUrl) throw new Error("missing test database");
    return mysql.createConnection(databaseUrl);
  }
  beforeAll(async () => {
    if (!(await serverUp())) throw new Error("server unavailable");
    admin = await newUser("batch-admin", { credits: 0n });
    const me = (await admin.get<{ user: { id: string; role: string } }>("/api/auth")).body.user;
    if (me.role !== "admin") {
      promotedId = me.id;
      const c = await db();
      try {
        await c.execute("UPDATE users SET role = 'admin' WHERE id = ?", [promotedId]);
      } finally {
        await c.end();
      }
    }
    for (const tag of ["batch-a", "batch-b", "batch-off"]) {
      const client = await newUser(tag, { credits: 0n });
      const u = (await client.get<{ user: { id: string; email: string } }>("/api/auth")).body.user;
      people.push({ client, id: u.id, email: u.email });
    }
    const c = await db();
    try {
      await c.execute("UPDATE users SET disabled = 1 WHERE id = ?", [people[2]?.id]);
    } finally {
      await c.end();
    }
  });
  afterAll(async () => {
    if (!promotedId) return;
    const c = await db();
    try {
      await c.execute("UPDATE users SET role = 'user' WHERE id = ?", [promotedId]);
    } finally {
      await c.end();
    }
  });

  type Line = { email: string; status: string };
  type Result = { lines: Line[]; credited: number; replayed: number; skipped: number };
  const batchKey = `batch-${Date.now()}`;
  const emails = () =>
    [
      people[0]?.email.toUpperCase(),
      people[1]?.email,
      people[2]?.email,
      `nobody-${Date.now()}@example.test`,
      people[0]?.email,
    ].join("\n");
  const balance = async (c: Client) =>
    (await c.get<{ balance: { availableMicroCredits: string } }>("/api/billing")).body.balance
      .availableMicroCredits;

  it("普通账号不能用", async () => {
    const r = await people[0]?.client.post("/api/billing/credits/batch", {
      emails: "a@example.test",
      preview: true,
    });
    expect(r?.status).toBe(403);
  });

  it("预览不入账;发放只给可发放的账号,每人一次;同批次重试不重复;当事人看得到审计", async () => {
    const preview = await admin.post<Result>("/api/billing/credits/batch", {
      emails: emails(),
      preview: true,
    });
    expect(preview.status).toBe(200);
    expect(preview.body.lines.map((l) => l.status)).toEqual([
      "ready",
      "ready",
      "disabled",
      "not_found",
      "duplicate",
    ]);
    expect(await balance(people[0]?.client as Client)).toBe("0");

    const body = { emails: emails(), credits: "12.5", reason: "E2E 批量发放" };
    const first = await admin.post<Result>("/api/billing/credits/batch", body, {
      "Idempotency-Key": batchKey,
    });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ credited: 2, replayed: 0, skipped: 3 });
    expect(await balance(people[0]?.client as Client)).toBe("12500000");
    expect(await balance(people[1]?.client as Client)).toBe("12500000");

    const again = await admin.post<Result>("/api/billing/credits/batch", body, {
      "Idempotency-Key": batchKey,
    });
    expect(again.body).toMatchObject({ credited: 0, replayed: 2 });
    expect(await balance(people[0]?.client as Client)).toBe("12500000");

    // 停用账号没有入账
    const c = await db();
    try {
      const [rows] = await c.execute(
        "SELECT COUNT(*) AS n FROM billing_ledger WHERE account_id = ?",
        [people[2]?.id],
      );
      expect(Number((rows as { n: number }[])[0]?.n)).toBe(0);
    } finally {
      await c.end();
    }

    type Audit = { items: { action: string; details?: { via?: string } }[] };
    const audit = (await people[1]?.client.get<Audit>("/api/audit?limit=50"))?.body;
    const credits = audit?.items.filter((i) => i.action === "billing.credit") ?? [];
    expect(credits).toHaveLength(1);
    expect(credits[0]?.details?.via).toBe("batch");
  });

  it("到账后审计缺失、账号被停用:原批次重试补齐审计,余额不变", async () => {
    const target = await newUser("batch-late", { credits: 0n });
    const u = (await target.get<{ user: { id: string; email: string } }>("/api/auth")).body.user;
    const key = `batch-late-${Date.now()}`;
    const body = { emails: u.email, credits: "3", reason: "E2E 补审计" };
    const first = await admin.post<Result>("/api/billing/credits/batch", body, {
      "Idempotency-Key": key,
    });
    expect(first.body).toMatchObject({ credited: 1 });
    const c = await db();
    try {
      // 模拟上次审计没写成;随后管理员停用了这个账号
      await c.execute("DELETE FROM audit_logs WHERE owner_id = ? AND action = 'billing.credit'", [
        u.id,
      ]);
      await c.execute("UPDATE users SET disabled = 1 WHERE id = ?", [u.id]);
    } finally {
      await c.end();
    }
    const again = await admin.post<Result>("/api/billing/credits/batch", body, {
      "Idempotency-Key": key,
    });
    expect(again.body.lines.map((l) => l.status)).toEqual(["replayed"]);
    // 停用账号用新批次仍拿不到
    const fresh = await admin.post<Result>("/api/billing/credits/batch", body, {
      "Idempotency-Key": `${key}-new`,
    });
    expect(fresh.body.lines.map((l) => l.status)).toEqual(["disabled"]);

    const c2 = await db();
    try {
      const [w] = await c2.execute(
        "SELECT available_micro_credits AS v FROM billing_wallets WHERE account_id = ?",
        [u.id],
      );
      expect(String((w as { v: string }[])[0]?.v)).toBe("3000000");
      const [a] = await c2.execute(
        "SELECT COUNT(*) AS n FROM audit_logs WHERE owner_id = ? AND action = 'billing.credit'",
        [u.id],
      );
      expect(Number((a as { n: number }[])[0]?.n)).toBe(1);
    } finally {
      await c2.end();
    }
  });
});
