import { ChunkCache } from "@/lib/modules/knowledge/application/chunk-cache";
import { type Chunk, retrieve } from "@/lib/modules/knowledge/domain/retrieval";
import { describe, expect, it } from "vitest";

function source(texts: Record<string, string> = {}) {
  const s = {
    texts,
    loads: [] as string[][],
    async chunksOf(ids: readonly string[]): Promise<Chunk[]> {
      s.loads.push([...ids]);
      return ids
        .filter((id) => s.texts[id] !== undefined)
        .map((id) => ({ docId: id, docTitle: `t-${id}`, index: 0, text: s.texts[id] ?? "" }));
    },
  };
  return s;
}

describe("ChunkCache(按文档 id 缓存,文档写入后不再修改)", () => {
  it("同一批文档只读一次正文;按清单顺序返回", async () => {
    const src = source({ a: "alpha", b: "beta" });
    const cache = new ChunkCache(src);
    expect((await cache.chunksOf(["b", "a"])).map((c) => c.docId)).toEqual(["b", "a"]);
    await cache.chunksOf(["a", "b"]);
    expect(src.loads).toEqual([["b", "a"]]);
  });

  it("只读缓存里没有的文档", async () => {
    const src = source({ a: "alpha", b: "beta", c: "gamma" });
    const cache = new ChunkCache(src);
    await cache.chunksOf(["a", "b"]);
    await cache.chunksOf(["a", "b", "c"]);
    expect(src.loads).toEqual([["a", "b"], ["c"]]);
  });

  it("改一篇 = 换成新 id 的文档:新清单检索到新内容,旧版本的清单仍检索到旧内容", async () => {
    const src = source({ v1: "Original content about binary trees" });
    const cache = new ChunkCache(src);
    expect(retrieve("binary trees", await cache.chunksOf(["v1"]))).toHaveLength(1);
    src.texts.v2 = "Updated content about hash tables";
    const draft = await cache.chunksOf(["v2"]);
    expect(retrieve("hash tables", draft).map((h) => h.docId)).toEqual(["v2"]);
    expect(draft.some((c) => c.text.includes("Original"))).toBe(false);
    const published = await cache.chunksOf(["v1"]);
    expect(published[0]?.text).toContain("Original");
  });

  it("不存在的文档跳过,也不反复去读", async () => {
    const src = source({ a: "alpha" });
    const cache = new ChunkCache(src);
    expect((await cache.chunksOf(["a", "gone"])).map((c) => c.docId)).toEqual(["a"]);
    await cache.chunksOf(["gone"]);
    expect(src.loads).toEqual([["a", "gone"]]);
  });

  it("超过容量淘汰最久未用的", async () => {
    const src = source({ a: "1", b: "2", c: "3" });
    const cache = new ChunkCache(src, 2);
    await cache.chunksOf(["a"]);
    await cache.chunksOf(["b"]);
    await cache.chunksOf(["a"]); // a 变成最近使用
    await cache.chunksOf(["c"]); // 淘汰 b
    src.loads = [];
    await cache.chunksOf(["a"]);
    await cache.chunksOf(["b"]);
    expect(src.loads).toEqual([["b"]]);
  });
});
