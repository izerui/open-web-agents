// 设计核对截图存到哪:默认存到测试输出目录 test-results/doc-shots/(不进 git);
// 要更新 docs/ 里的设计记录截图时显式打开:OWA_UPDATE_DOC_SHOTS=1 pnpm test:e2e-ui:shots。
//
// 【为什么】曾经每跑一次浏览器测试都直接覆盖 docs/ 里的几十张截图,
// 渲染上一个像素的差别也会让工作区多出一堆改动,得手动还原,还容易被误提交。
import path from "node:path";

/** docsDir:相对仓库根的 docs/ 子目录 */
export function docShotDir(docsDir: string): string {
  if (process.env.OWA_UPDATE_DOC_SHOTS === "1") return path.resolve(docsDir);
  return path.resolve("test-results/doc-shots", path.relative("docs", docsDir));
}
