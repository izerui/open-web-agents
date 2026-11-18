// SSE 心跳:每隔一段时间写一行注释(以冒号开头,客户端解析时忽略)。
//
// 【为什么要】一轮运行里模型思考、工具执行可能几分钟不出事件。反向代理、负载均衡
// 常在连接空闲 60 秒左右把它掐掉,客户端只能反复重连,重连次数用完就显示「结局未知」。
// 有心跳,连接就不会因为空闲被掐。

export const HEARTBEAT_MS = 15_000;

/** 开始心跳;write 返回 false 表示连接已关,心跳随之停止。返回停止函数。 */
export function startHeartbeat(write: (chunk: string) => boolean, ms = HEARTBEAT_MS): () => void {
  const timer = setInterval(() => {
    if (!write(": ping\n\n")) clearInterval(timer);
  }, ms);
  return () => clearInterval(timer);
}
