// 平台的统计口径按北京时间(UTC+8):计费的自然月、用量与对账的按天分组都以北京时间 0 点为界。
// 中国大陆不实行夏令时,固定偏移即可 —— 不依赖服务器、容器或浏览器的时区设置(服务器、容器多是 UTC)。
// 纯函数,前后端共用。

export const BEIJING_OFFSET_MS = 8 * 3600_000;

/** 北京时间的日期键 "2026-11-21" */
export function beijingDayKey(ms: number): string {
  return new Date(ms + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
}

/** MySQL 里把时间列换算成北京时间(与会话时区无关) */
export const BEIJING_TZ_SQL = "+08:00";
