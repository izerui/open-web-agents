import { randomUUID } from "node:crypto";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { knowledgeDocs } from "@/lib/db/schema";
import {
  KNOWLEDGE_LIMITS,
  KnowledgeLimitExceeded,
  type KnowledgeLimits,
  KnowledgeWriteAborted,
  KnowledgeWriteUncertain,
  batchLimitViolation,
} from "@/lib/modules/knowledge/domain/limits";
import { type Chunk, chunkText } from "@/lib/modules/knowledge/domain/retrieval";
import { inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import type mysql from "mysql2/promise";
import mysqlPromise from "mysql2/promise";

export interface KnowledgeDoc {
  id: string;
  agentId: string;
  title: string;
  content: string;
  createdAt: number;
}

export interface NewKnowledgeDoc {
  id: string;
  agentId: string;
  title: string;
  content: string;
}

export interface KnowledgeListItem extends Omit<KnowledgeDoc, "content"> {
  chars: number;
  /** 是否参与检索:按 (创建时间, id) 升序的前 maxDocs 篇 */
  searchable: boolean;
}

export interface KnowledgeListing {
  /** 新的在前(展示顺序) */
  docs: KnowledgeListItem[];
  usage: { docs: number; chars: number };
  limits: KnowledgeLimits;
}

/**
 * 知识文档仓储。
 *
 * 【文档写入后不再修改】草稿用哪些文档记在智能体的知识文档清单里(agents.knowledge,读出为
 * config.knowledge),发布时随配置冻结进版本。已发布的版本还引用着旧文档,所以:
 * 改一篇 = 存一份新的、在草稿清单里换掉旧的;删一篇 = 从草稿清单里拿掉,原文保留。
 * 于是任一版本的清单都能还原出当时的资料,运行、评测、回滚、克隆对应同一份。
 */
export class MysqlKnowledgeRepo {
  constructor(
    private readonly db: Db,
    private readonly limits: KnowledgeLimits = KNOWLEDGE_LIMITS,
    /**
     * 底层连接池。给了它,带期限的 createMany 自己从池里拿连接、拿连接有界,整个写入(含回读)
     * 在这一个连接上完成;不给(如嵌在别的事务里用)则走 db 本身
     */
    private readonly pool?: mysql.Pool,
  ) {}

  /**
   * 从池里拿一个连接,最多等到 deadline。等不到抛 KnowledgeWriteAborted("timeout");
   * 那之后池子才分到的连接拿到就立刻还回去,不占着。等待期间调用方取消同样放弃
   */
  private acquire(pool: mysql.Pool, deadline: number, signal?: AbortSignal) {
    return new Promise<mysql.PoolConnection>((resolve, reject) => {
      let gaveUp = false;
      const giveUp = (why: "timeout" | "aborted") => {
        if (gaveUp) return;
        gaveUp = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        reject(new KnowledgeWriteAborted(why));
      };
      const onAbort = () => giveUp("aborted");
      const timer = setTimeout(() => giveUp("timeout"), Math.max(0, deadline - Date.now()));
      signal?.addEventListener("abort", onAbort, { once: true });
      pool.getConnection().then(
        (conn) => {
          if (gaveUp) {
            conn.release();
            return;
          }
          gaveUp = true;
          clearTimeout(timer);
          signal?.removeEventListener("abort", onAbort);
          resolve(conn);
        },
        (err) => {
          if (gaveUp) return;
          gaveUp = true;
          clearTimeout(timer);
          signal?.removeEventListener("abort", onAbort);
          reject(err);
        },
      );
    });
  }

  /**
   * 新增一篇。超限抛 KnowledgeLimitExceeded。
   * 计数与插入在同一事务里、先锁住智能体那一行:并发上传不能各自看到"还差一篇"而一起越过上限。
   */
  async create(d: NewKnowledgeDoc): Promise<KnowledgeDoc> {
    const [got] = await this.createMany(d.agentId, [d]);
    if (!got) throw new Error(`knowledge doc insert failed: ${d.id}`);
    return got;
  }

  /**
   * 一次新增多篇(上传的长文件切成的几篇):全部进库或全部不进,上限按这几篇合计判定。
   * 计数与插入在同一事务里、先锁住智能体那一行 —— 并发上传不能各自看到"还差一篇"而一起越过上限。
   *
   * opts.deadline / opts.signal:调用方的期限与取消(上传请求)。【不能只在外面计时】等行锁期间
   * 调用方超时或断开,锁一释放这里照样会插入并提交 —— 用户看到失败,文档却进了库。所以:
   * 本事务的等锁时间不超过剩余时间(到点 MySQL 报等锁超时、回滚);拿到锁后、插入后提交前各复查一次,
   * 已取消或已超时就抛 KnowledgeWriteAborted,事务回滚,一篇都不写
   */
  async createMany(
    agentId: string,
    docs: NewKnowledgeDoc[],
    opts: { deadline?: number; signal?: AbortSignal } = {},
  ): Promise<KnowledgeDoc[]> {
    if (docs.some((d) => d.agentId !== agentId)) throw new Error("docs 必须属于同一个智能体");
    if (docs.length === 0) return [];
    const check = () => {
      if (opts.signal?.aborted) throw new KnowledgeWriteAborted("aborted");
      if (opts.deadline !== undefined && Date.now() > opts.deadline) {
        throw new KnowledgeWriteAborted("timeout");
      }
    };
    check();
    // 有期限且有连接池:拿连接有界,整个写入(含回读)在这一个连接上完成,提交后不再排队拿连接
    const conn =
      opts.deadline !== undefined && this.pool
        ? await this.acquire(this.pool, opts.deadline, opts.signal)
        : null;
    const db = conn ? (drizzle(conn, { schema, mode: "default" }) as unknown as Db) : this.db;

    /** 提交前的全部工作:限制等锁时间、锁行、计数、插入、事务内回读、恢复会话设置。返回回读的记录 */
    const work = async (q: Q): Promise<KnowledgeDoc[]> => {
      let restoreLockWait: number | null = null;
      try {
        if (opts.deadline !== undefined) {
          // innodb_lock_wait_timeout 只能按整秒设,向上取整:多出的不到一秒由下面拿到锁后的复查兜住
          const seconds = Math.max(1, Math.ceil((opts.deadline - Date.now()) / 1000));
          const prev = await q.execute(sql`SELECT @@SESSION.innodb_lock_wait_timeout AS v`);
          restoreLockWait = Number(((prev as unknown as [{ v: number }[]])[0] ?? [])[0]?.v ?? 50);
          await q.execute(sql.raw(`SET SESSION innodb_lock_wait_timeout = ${seconds}`));
        }
        let locked: unknown;
        try {
          locked = await q.execute(
            sql`SELECT id, knowledge FROM agents WHERE id = ${agentId} LIMIT 1 FOR UPDATE`,
          );
        } catch (err) {
          // 1205 = ER_LOCK_WAIT_TIMEOUT:等锁到了期限
          if ((err as { errno?: number }).errno === 1205)
            throw new KnowledgeWriteAborted("timeout");
          throw err;
        }
        const lockedRows = (locked as unknown as [{ knowledge: unknown }[]])[0];
        if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
          throw new Error(`agent not found: ${agentId}`);
        }
        // 等锁期间可能已经断开或到点
        check();
        const current = docIdsOf(lockedRows[0]?.knowledge);
        const reason = batchLimitViolation(
          await usageOf(q, current),
          docs.map((d) => [...d.content].length),
          this.limits,
        );
        if (reason) throw new KnowledgeLimitExceeded(reason);
        await q.insert(knowledgeDocs).values(docs);
        await setDraft(q, agentId, [...current, ...docs.map((d) => d.id)]);
        // 回读在事务内、同一个连接上做:提交后再去池里排队拿连接,又是一段不限时的等待
        const rows = await q
          .select()
          .from(knowledgeDocs)
          .where(
            inArray(
              knowledgeDocs.id,
              docs.map((d) => d.id),
            ),
          );
        const byId = new Map(rows.map((r) => [r.id, r]));
        return docs.map((d) => {
          const r = byId.get(d.id);
          if (!r) throw new Error(`knowledge doc insert failed: ${d.id}`);
          return {
            id: r.id,
            agentId: r.agentId,
            title: r.title,
            content: r.content,
            createdAt: r.createdAt.getTime(),
          };
        });
      } finally {
        // 会话设置不受事务影响,提交前就恢复:提交之后这个连接上不再有任何查询
        if (restoreLockWait !== null) {
          await q
            .execute(sql.raw(`SET SESSION innodb_lock_wait_timeout = ${restoreLockWait}`))
            .catch(() => {});
        }
      }
    };

    // 嵌在别的事务里用(没有独占连接):照旧用事务包装,提交由外层决定
    if (!conn) {
      let saved: KnowledgeDoc[] = [];
      await db.transaction(async (tx) => {
        saved = await work(tx);
        check();
      });
      return saved;
    }

    // 【独占连接:自己控制事务,分清"确认没提交"与"提交结果未知"】
    // 取消或到期时直接销毁这个连接,并发起后台 KILL 结束服务端会话(不等 KILL 完成;连接已断,
    // 服务端会话不可能再提交)。COMMIT 发出之前终止:确认没有入库;发出之后终止或失联:结果未知
    let terminated: "timeout" | "aborted" | null = null;
    let committing = false;
    // 事务已确定结束(COMMIT 或 ROLLBACK 成功返回)才是干净的连接,才能还给池子。否则(COMMIT/ROLLBACK
    // 报错、开事务失败……)连接上可能还挂着未结束的事务:还回去,下一个借用者的 START TRANSACTION
    // 会把它隐式提交。这种连接一律销毁、结束服务端会话,不再复用
    let clean = false;
    /** 销毁连接,并在后台发起 KILL 结束服务端会话(不等 KILL 完成) */
    const discard = () => {
      const threadId = (conn as unknown as { connection?: { threadId?: number } }).connection
        ?.threadId;
      try {
        conn.destroy();
      } catch {
        // 已经断了
      }
      if (threadId) void this.killSession(threadId);
    };
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    // mysql2 的 destroy() 之后,正在执行的查询的回调再也不会被调用(实测会一直挂着):终止时由这里给出结论
    let stopped: (err: Error) => void = () => {};
    const stoppedPromise = new Promise<never>((_, reject) => {
      stopped = reject;
    });
    stoppedPromise.catch(() => {});
    const terminate = (why: "timeout" | "aborted") => {
      if (terminated) return;
      terminated = why;
      stopped(committing ? new KnowledgeWriteUncertain() : new KnowledgeWriteAborted(why));
      discard();
    };
    const onAbort = () => terminate("aborted");
    if (opts.deadline !== undefined) {
      killTimer = setTimeout(() => terminate("timeout"), Math.max(0, opts.deadline - Date.now()));
    }
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    if (opts.signal?.aborted) onAbort();
    const run = async (): Promise<KnowledgeDoc[]> => {
      await conn.query("START TRANSACTION");
      let saved: KnowledgeDoc[];
      try {
        saved = await work(db);
        // 提交前最后一次:此刻放弃,回滚
        check();
      } catch (err) {
        if (!terminated) {
          await conn.query("ROLLBACK").then(
            () => {
              clean = true;
            },
            () => {},
          );
        }
        throw err;
      }
      committing = true;
      try {
        await conn.query("COMMIT");
      } catch {
        // COMMIT 发出后出错:服务端可能已经提交,也可能连接还活着、事务仍开着(连接随后丢弃,见 finally)
        throw new KnowledgeWriteUncertain();
      }
      clean = true;
      // 已提交:立刻撤掉终止计时,之后不再有任何会失败的步骤
      clearTimeout(killTimer);
      committing = false;
      return saved;
    };
    try {
      const writing = run();
      writing.catch(() => {});
      return await Promise.race([writing, stoppedPromise]);
    } catch (err) {
      if (err instanceof KnowledgeWriteUncertain) throw err;
      // 连接是我们终止的:按终止原因报,不报底层的"连接已断开"
      if (terminated) throw new KnowledgeWriteAborted(terminated);
      throw err;
    } finally {
      clearTimeout(killTimer);
      opts.signal?.removeEventListener("abort", onAbort);
      // 终止时已销毁;事务没确定结束的连接也销毁,只有干净的才归还
      if (!terminated) {
        if (clean) conn.release();
        else discard();
      }
    }
  }

  /**
   * 在服务端结束一个会话(另开一条临时连接执行 KILL,不占连接池)。只销毁本地连接时,服务端那条
   * 会话可能还在等锁,直到等锁超时才发现客户端没了。尽力而为、有界:失败不影响结果(事务未提交,
   * 连接已断,本来就提交不了)
   */
  private async killSession(threadId: number): Promise<void> {
    const config = (this.pool as unknown as { pool?: { config?: { connectionConfig?: object } } })
      ?.pool?.config?.connectionConfig;
    if (!config) return;
    let killer: mysql.Connection | undefined;
    const timer = setTimeout(() => killer?.destroy(), 5_000);
    try {
      killer = await mysqlPromise.createConnection({ ...config, connectTimeout: 3_000 });
      await killer.query("KILL ?", [threadId]);
    } catch {
      // 会话可能已经自己结束了
    } finally {
      clearTimeout(timer);
      await killer?.end().catch(() => killer?.destroy());
    }
  }

  async get(id: string): Promise<KnowledgeDoc | null> {
    const [doc] = await this.getMany([id]);
    return doc ?? null;
  }

  /** 按 id 取多篇(带正文),顺序与 ids 一致;不存在的跳过 */
  async getMany(ids: readonly string[]): Promise<KnowledgeDoc[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .select()
      .from(knowledgeDocs)
      .where(inArray(knowledgeDocs.id, [...ids]));
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids.flatMap((id) => {
      const r = byId.get(id);
      return r
        ? [
            {
              id: r.id,
              agentId: r.agentId,
              title: r.title,
              content: r.content,
              createdAt: r.createdAt.getTime(),
            },
          ]
        : [];
    });
  }

  /**
   * 列出一份文档清单(草稿的,或某个版本的)里的文档,不带正文。
   * 清单按加入顺序;展示新的在前。清单前 maxDocs 篇参与检索(写入时已有上限,正常都参与)。
   */
  async list(docIds: readonly string[]): Promise<KnowledgeListing> {
    const ids = [...docIds];
    const rows = ids.length
      ? await this.db
          .select({
            id: knowledgeDocs.id,
            agentId: knowledgeDocs.agentId,
            title: knowledgeDocs.title,
            createdAt: knowledgeDocs.createdAt,
            chars: sql<number>`CHAR_LENGTH(${knowledgeDocs.content})`,
          })
          .from(knowledgeDocs)
          .where(inArray(knowledgeDocs.id, ids))
      : [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    const items = ids.flatMap((id, i) => {
      const r = byId.get(id);
      return r
        ? [
            {
              id: r.id,
              agentId: r.agentId,
              title: r.title,
              createdAt: r.createdAt.getTime(),
              chars: Number(r.chars),
              searchable: i < this.limits.maxDocs,
            },
          ]
        : [];
    });
    return {
      docs: items.reverse(),
      usage: { docs: items.length, chars: items.reduce((n, d) => n + d.chars, 0) },
      limits: this.limits,
    };
  }

  /**
   * 从草稿里拿掉一篇。原文保留:已发布的版本可能还引用它。不在草稿里返回 false
   */
  async remove(agentId: string, docId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const current = await lockDraft(tx, agentId);
      if (!current?.includes(docId)) return false;
      await setDraft(
        tx,
        agentId,
        current.filter((id) => id !== docId),
      );
      return true;
    });
  }

  /**
   * 改一篇:存一份新的,在草稿清单的同一位置换掉旧的(旧的原文保留给引用它的版本)。
   * 返回新文档(id 变了);不在草稿里返回 null。
   */
  async update(
    agentId: string,
    docId: string,
    data: { title?: string; content?: string },
  ): Promise<KnowledgeDoc | null> {
    return this.db.transaction(async (tx) => {
      const current = await lockDraft(tx, agentId);
      const at = current?.indexOf(docId) ?? -1;
      if (!current || at < 0) return null;
      const [old] = await tx
        .select()
        .from(knowledgeDocs)
        .where(inArray(knowledgeDocs.id, [docId]));
      if (!old) return null;
      const content = data.content ?? old.content;
      if (data.content !== undefined) {
        if ([...content].length > this.limits.maxDocChars) {
          throw new KnowledgeLimitExceeded("单篇文档字符数超出限制");
        }
        const usage = await usageOf(tx, current);
        if (
          usage.chars + [...content].length - [...old.content].length >
          this.limits.maxTotalChars
        ) {
          throw new KnowledgeLimitExceeded("修改后总字符数超出限制");
        }
      }
      const next = {
        id: randomUUID().replace(/-/g, "").slice(0, 24),
        agentId,
        title: data.title ?? old.title,
        content,
      };
      await tx.insert(knowledgeDocs).values(next);
      await setDraft(
        tx,
        agentId,
        current.map((id) => (id === docId ? next.id : id)),
      );
      const [r] = await tx
        .select()
        .from(knowledgeDocs)
        .where(inArray(knowledgeDocs.id, [next.id]));
      if (!r) return null;
      return {
        id: r.id,
        agentId: r.agentId,
        title: r.title,
        content: r.content,
        createdAt: r.createdAt.getTime(),
      };
    });
  }

  /**
   * 一份清单里的文档切成的片段,供检索。按清单顺序取前 maxDocs 篇(与 list 的「参与检索」一致)。
   * 切块在读取时算而非入库时算:文档写入后不再修改,上层按文档 id 缓存切好的片段。
   */
  async chunksOf(docIds: readonly string[]): Promise<Chunk[]> {
    const out: Chunk[] = [];
    for (const r of await this.getMany(docIds.slice(0, this.limits.maxDocs))) {
      for (const [i, text] of chunkText(r.content).entries()) {
        out.push({ docId: r.id, docTitle: r.title, index: i, text });
      }
    }
    return out;
  }
}

type Q = Pick<Db, "execute" | "select" | "insert" | "update">;

function docIdsOf(raw: unknown): string[] {
  const v = typeof raw === "string" ? JSON.parse(raw) : raw;
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/** 锁住智能体那一行并读出草稿清单;智能体不存在为 null */
async function lockDraft(q: Pick<Db, "execute">, agentId: string): Promise<string[] | null> {
  const res = await q.execute(
    sql`SELECT knowledge FROM agents WHERE id = ${agentId} LIMIT 1 FOR UPDATE`,
  );
  const rows = (res as unknown as [{ knowledge: unknown }[]])[0];
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return docIdsOf(rows[0]?.knowledge);
}

async function setDraft(q: Pick<Db, "update">, agentId: string, ids: string[]): Promise<void> {
  await q
    .update(schema.agents)
    .set({ knowledge: ids.length ? ids : null })
    .where(sql`${schema.agents.id} = ${agentId}`);
}

/** 一份清单的篇数与合计字数(上限按草稿清单算,不按这个智能体存过的全部文档) */
async function usageOf(
  q: Pick<Db, "select">,
  ids: readonly string[],
): Promise<{ docs: number; chars: number }> {
  if (ids.length === 0) return { docs: 0, chars: 0 };
  const [u] = await q
    .select({
      docs: sql<number>`COUNT(*)`,
      chars: sql<number>`COALESCE(SUM(CHAR_LENGTH(${knowledgeDocs.content})), 0)`,
    })
    .from(knowledgeDocs)
    .where(inArray(knowledgeDocs.id, [...ids]));
  return { docs: Number(u?.docs ?? 0), chars: Number(u?.chars ?? 0) };
}
