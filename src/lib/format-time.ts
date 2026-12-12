/**
 * 全站统一的时间显示:同一年 `MM-DD HH:mm`,跨年 `YYYY-MM-DD HH:mm`,按浏览器所在时区。
 * 不用 toLocaleString —— 它跟浏览器语言走,英文环境下会变成 11/12/2026, 11:56 PM。
 */
export function formatTime(ms: number, now: number = Date.now()): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "—";
  const p = (n: number) => String(n).padStart(2, "0");
  const md = `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  return d.getFullYear() === new Date(now).getFullYear() ? md : `${d.getFullYear()}-${md}`;
}

/**
 * 列表里的短时间(原型「最近会话」「会话列表」同款):今天写 `HH:mm`,昨天写「昨天」,
 * 同一年更早写 `MM-DD`,跨年写 `YYYY-MM-DD`。按日历日算(凌晨看昨晚的也是「昨天」),不按 24 小时。
 */
export function formatShortTime(ms: number, now: number = Date.now()): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "—";
  const p = (n: number) => String(n).padStart(2, "0");
  const n = new Date(now);
  const dayOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((dayOf(n) - dayOf(d)) / 86_400_000);
  if (days === 0) return `${p(d.getHours())}:${p(d.getMinutes())}`;
  if (days === 1) return "昨天";
  const md = `${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return d.getFullYear() === n.getFullYear() ? md : `${d.getFullYear()}-${md}`;
}
