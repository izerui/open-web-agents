#!/usr/bin/env bash
#
# 端到端测试的起停编排:构建 → 起服务 → 等就绪 → 跑断言 → 无论成败都拆干净。
#
# 为什么需要它:这一轮审查里最严重的几个缺陷(越权、API Key 枚举、假的停止按钮)
# 单测全都是绿的,只有从 HTTP 打进去才暴露。而此前那些验证全靠我手工敲命令 ——
# 换句话说,下次谁把它们改坏了,不会有任何人知道。
#
# 用法:
#   pnpm test:e2e                     # 自己起停(默认端口 3100,不碰你正在跑的 5678)
#   OWA_E2E_BASE_URL=... pnpm test:e2e:run   # 打到一个已经起好的服务上
set -uo pipefail

PORT="${OWA_E2E_PORT:-3100}"
BASE="http://localhost:${PORT}"
LOG="${TMPDIR:-/tmp}/owa-e2e-server.log"
SERVER_PID=""

cleanup() {
  if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "[e2e] 关闭测试服务(pid=$SERVER_PID)"
    kill -TERM "$SERVER_PID" 2>/dev/null || true
    for _ in $(seq 1 20); do kill -0 "$SERVER_PID" 2>/dev/null || break; sleep 0.5; done
    kill -9 "$SERVER_PID" 2>/dev/null || true
  fi
}
# 无论测试成败、还是被 Ctrl-C,都要把服务拆掉 —— 留一个占着端口的僵尸进程
# 会让下一次运行以完全无关的方式失败
trap cleanup EXIT INT TERM

if [ -n "${OWA_E2E_BASE_URL:-}" ]; then
  echo "[e2e] 复用已有服务:$OWA_E2E_BASE_URL"
else
  # 端口被占就直接停,别让测试打到一个来路不明的进程上
  if lsof -ti:"$PORT" >/dev/null 2>&1; then
    echo "[e2e] 端口 $PORT 已被占用,先释放它或用 OWA_E2E_PORT 换一个" >&2
    exit 1
  fi

  # CI 里前一步已经构建过,没必要再来一遍(构建是这条流水线里最慢的一环)
  if [ "${OWA_E2E_SKIP_BUILD:-0}" = "1" ]; then
    echo "[e2e] 跳过构建(OWA_E2E_SKIP_BUILD=1)"
  else
    echo "[e2e] 构建…"
    pnpm build >/dev/null || { echo "[e2e] 构建失败" >&2; exit 1; }
  fi

  echo "[e2e] 起服务(端口 $PORT,日志 $LOG)…"
  # 套件从同一地址注册几十个账号,按来源地址的登录/注册限流会误伤;按账号的限流照常生效
  # 每个智能体的调用限流调低,好让限流用例几十次请求内就能撞上;已有用例对单个智能体
  # 每分钟的调用远低于它。测试从 OWA_E2E_INVOKE_AGENT_LIMIT 得知这个值
  export OWA_E2E_INVOKE_AGENT_LIMIT="${OWA_INVOKE_RATE_LIMIT_PER_AGENT:-20}"
  # MCP 测试连接的 e2e 把模拟 MCP 服务放在本机内网地址上:内网须显式放行(回环与云元数据始终禁止)。
  # 测试据 OWA_E2E_ALLOW_PRIVATE 得知放行了
  export OWA_E2E_ALLOW_PRIVATE="${OWA_WEBHOOK_ALLOW_PRIVATE:-1}"
  # 【不用 pnpm start(next start)】next.config.ts 是 output:"standalone",这两者官方明说
  # 不兼容(next start 自己会警告改用 server.js)。实测代价不只是警告:同机同产物下
  # next start 每条请求约 1 秒、standalone 约 2 毫秒,而 beforeAll 串行要打十几条请求、
  # 运行类用例还要等服务把一轮跑完 —— 这点固定开销专门坑在最慢的那条路径上。
  # 走 standalone 还顺带验了 Dockerfile 的真实启动方式
  OWA_WEBHOOK_ALLOW_PRIVATE="$OWA_E2E_ALLOW_PRIVATE" \
  OWA_INVOKE_RATE_LIMIT_PER_AGENT="$OWA_E2E_INVOKE_AGENT_LIMIT" \
  OWA_AUTH_IP_RATE_LIMIT="${OWA_AUTH_IP_RATE_LIMIT:-0}" \
  PORT="$PORT" HOSTNAME=0.0.0.0 \
    node scripts/start-standalone.mjs >"$LOG" 2>&1 &
  SERVER_PID=$!

  ready=""
  # 第一个请求故意打【页面】而不是 /api/health:服务里同一个错误类会在页面与接口两套
  # 模块图里各有一份,容器由先加载的那一份创建。生产上第一个请求多半是页面 —— 曾经因此
  # 所有该 401/403/404 的接口都变成 500,而 e2e 一直先打 /api/health,从没测出来。
  # 让整套 e2e 在"页面先加载"这种更严格的条件下跑
  for _ in $(seq 1 60); do
    if curl -sf "${BASE}/login" >/dev/null 2>&1; then ready=1; break; fi
    # 服务自己先挂了就别再空等
    kill -0 "$SERVER_PID" 2>/dev/null || break
    sleep 1
  done
  if [ -z "$ready" ]; then
    echo "[e2e] 服务未能就绪,日志尾部:" >&2
    tail -30 "$LOG" >&2
    exit 1
  fi

  # 就绪探针要真的 ready —— 依赖没起来时早点失败,好过让断言以奇怪的方式红
  if ! curl -sf "${BASE}/api/health" >/dev/null 2>&1; then
    echo "[e2e] 服务活着但未就绪(MySQL / Redis 没起?):" >&2
    curl -s "${BASE}/api/health" >&2; echo >&2
    exit 1
  fi

  export OWA_E2E_BASE_URL="$BASE"
  # 少数用例需要直接改服务端库里【自己刚建的】账号(如把额度设为 0 模拟耗尽 —— e2e 建不出管理员)。
  # 只有库地址来自环境变量时才导出:没设的话服务读的是 .env 文件,测试无从确知是哪个库,宁可跳过
  if [ -n "${OWA_DATABASE_URL:-}" ]; then export OWA_E2E_DATABASE_URL="$OWA_DATABASE_URL"; fi
  # 同理:审批用例要以 worker 的身份往服务用的 Redis 里发起一条待审请求
  if [ -n "${OWA_REDIS_URL:-}" ]; then export OWA_E2E_REDIS_URL="$OWA_REDIS_URL"; fi
  echo "[e2e] 就绪:$BASE"
fi

# 全新的库里还没有默认模型(sonnet 等别名):建一套测试用的,否则建智能体全是 400。已配过的不动
if [ -n "${OWA_E2E_DATABASE_URL:-}" ]; then
  npx tsx e2e/seed-models.ts
fi

echo "[e2e] 跑断言…"
# 参数原样交给 vitest:bash scripts/e2e.sh e2e/market.e2e.ts 只跑这一个文件
npx vitest run --config vitest.e2e.config.ts "$@"
