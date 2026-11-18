// 知识片段缓存:按文档 id 缓存切好的片段。
//
// 【为什么需要】检索曾经每次运行都把全部文档正文读出来、现场切块 ——
// 复杂度随语料线性增长,文档一多,每轮运行都白白多读几 MB。
// 文档写入后不再修改(改一篇是换一份新的,见 MysqlKnowledgeRepo),同一个 id 的片段永远不变,
// 所以按 id 缓存不会过期;每轮只读缓存里还没有的文档。

import type { Chunk } from "@/lib/modules/knowledge/domain/retrieval";

export interface ChunkSource {
  chunksOf(docIds: readonly string[]): Promise<Chunk[]>;
}

export class ChunkCache {
  private readonly entries = new Map<string, Chunk[]>();

  constructor(
    private readonly source: ChunkSource,
    private readonly maxDocs = 5000,
  ) {}

  /** 一份文档清单的全部片段,按清单顺序 */
  async chunksOf(docIds: readonly string[]): Promise<Chunk[]> {
    const missing = docIds.filter((id) => !this.entries.has(id));
    if (missing.length) {
      const fresh = new Map<string, Chunk[]>(missing.map((id) => [id, []]));
      for (const c of await this.source.chunksOf(missing)) fresh.get(c.docId)?.push(c);
      for (const [id, chunks] of fresh) this.entries.set(id, chunks);
    }
    const out: Chunk[] = [];
    for (const id of docIds) {
      const hit = this.entries.get(id);
      if (!hit) continue;
      // 重新插入,让 Map 的插入序充当最近使用序
      this.entries.delete(id);
      this.entries.set(id, hit);
      out.push(...hit);
    }
    while (this.entries.size > this.maxDocs) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
    return out;
  }
}
