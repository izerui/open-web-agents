"use client";

import {
  Aurora,
  DotField,
  type FeedEvent,
  Grain,
  LiveFeed,
  MarkWord,
} from "@/components/motion/effects";
import { Wordmark } from "@/components/shell/brand-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AvatarRow } from "@/features/explore/avatar-row";
import { errorText } from "@/lib/fetch-json";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/* 品牌区「刚刚在平台上」的动态(原型 login.html feed):装饰用,读屏不读 */
const FEED: readonly FeedEvent[] = [
  { agent: "expense-reviewer", name: "报销审核助手", text: "审完 12 张发票，2 张需审批" },
  { agent: "meeting-notes", name: "会议纪要整理", text: "从 42 分钟录音里整理出 5 条待办" },
  { agent: "code-review", name: "代码审查员", text: "在 PR #318 里找到 1 个并发问题" },
  { agent: "sql-helper", name: "SQL 助手", text: "生成了「上月各部门报销总额」" },
  { agent: "contract-diff", name: "合同条款比对", text: "标出 3 处对我方不利的修改" },
  { agent: "weekly-report", name: "周报生成器", text: "第 45 周周报已发出" },
  { agent: "kb-qa", name: "客服知识问答", text: "回答了「退货运费谁出」" },
];
import {
  type AuthFieldErrors,
  type AuthMode,
  authSuccessText,
  shouldClearPassword,
  validateAuthForm,
} from "./auth-form";

const MODES = {
  login: { title: "登录以继续", lead: "用你的邮箱和密码登录。", submit: "登录" },
  register: {
    title: "创建账号",
    lead: "注册后是普通账号，可以使用市场里的智能体，也能搭建自己的。",
    submit: "创建账号",
  },
  first: {
    title: "创建管理员账号",
    lead: "欢迎使用 Open Web Agents。先创建第一个账号。",
    submit: "创建管理员账号",
  },
} as const;

export function LoginForm({
  firstRun,
  allowSignup,
  next = "/",
}: {
  firstRun: boolean;
  /** 平台关闭自助注册时不展示注册入口(第一个账号始终可以注册)。 */
  allowSignup: boolean;
  /** 登录成功后去哪:被页面守卫送来时是原页面(已由服务端收成站内路径) */
  next?: string;
}) {
  const router = useRouter();
  // 首次部署(库里还没有用户)默认落在注册页,省掉"先注册再登录"的困惑
  const [mode, setMode] = useState<AuthMode>(firstRun ? "register" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  // 注册一律要求再输一遍密码(取舍 9):首次部署建的是管理员,普通注册打错一个字符也只能找管理员重置
  const needConfirm = mode === "register";
  const copy = MODES[mode === "register" ? (firstRun ? "first" : "register") : "login"];

  async function submit() {
    if (busy) return;
    const errors = validateAuthForm({ mode, email, password, confirm });
    setFieldErrors(errors);
    if (errors.email) return emailRef.current?.focus();
    if (errors.password) return passwordRef.current?.focus();
    if (errors.confirm) return confirmRef.current?.focus();
    setBusy(true);
    setError(null);
    let status: number | null = null;
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: mode, email: email.trim(), password }),
      });
      status = res.status;
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? `请求失败（HTTP ${res.status}）`);
      toast.success(authSuccessText(mode, firstRun));
      router.replace(next);
      router.refresh();
    } catch (e) {
      setError(errorText(e));
      if (shouldClearPassword(mode, status)) {
        setPassword("");
        // 等清空后的值渲染完再聚焦
        requestAnimationFrame(() => passwordRef.current?.focus());
      }
    } finally {
      setBusy(false);
    }
  }

  function field(name: keyof AuthFieldErrors) {
    const message = fieldErrors[name];
    return {
      "aria-invalid": message ? true : undefined,
      "aria-describedby": message ? `login-${name}-error` : undefined,
    } as const;
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-8 max-md:items-start max-md:p-4">
      <div className="grid min-h-[580px] w-full max-w-[980px] grid-cols-[minmax(0,1fr)_440px] overflow-hidden rounded-lg border border-line-soft bg-card shadow-pop max-md:min-h-0 max-md:grid-cols-1">
        {/* 手机上头图只留一行品牌,不把表单挤到首屏下半部分 */}
        {/* 品牌区(原型 .lg-left,PawMaaS 登录页同款):深色面上的极光、点阵光场、颗粒、动态列表 */}
        <section className="owa-dark-panel flex flex-col px-11 py-10 max-md:px-6 max-md:py-4">
          {/* 原型在「减少动态效果」时不挂极光、颗粒和动态列表(owa.js scan),这里同样整组隐藏 */}
          <div className="contents motion-reduce:hidden">
            <Aurora />
            <Grain />
          </div>
          <DotField />
          {/* 和顶栏同一个文字标 —— 登录是第一眼,不该是唯一没有品牌的页面;原型这里是 15px 半粗,比顶栏小一号 */}
          <Wordmark className="text-[15px] leading-6 font-semibold text-on-dark-strong" />
          <AvatarRow
            size={54}
            ringClassName="ring-surface-dark"
            avatarClassName="max-md:size-9"
            className="mt-14 max-md:hidden"
          />
          <h1 className="mt-7 mb-3.5 font-display text-[38px] leading-[1.3] font-[650] tracking-[-0.018em] text-on-dark-strong max-md:sr-only">
            <HeadlineBlurIn />
          </h1>
          <p className="text-[15px] leading-[1.7] text-on-dark-muted max-md:hidden">
            在市场里找一个直接用，或者说清规则搭一个自己的：评测通过再发布，用 API 接进你的系统。
          </p>
          <div className="max-md:hidden motion-reduce:hidden">
            <LiveFeed events={FEED} />
          </div>
          <p className="mt-auto text-[13px] text-on-dark-muted max-md:hidden">
            自部署版本，数据保存在你们自己的服务器上。
          </p>
        </section>

        <section className="flex flex-col px-11 pt-11 pb-9 max-md:px-6 max-md:pt-7 max-md:pb-8">
          <h2 className="mb-1.5 font-display text-[28px] leading-[1.25] font-[650] tracking-[-0.018em]">
            {copy.title}
          </h2>
          <p className="mb-6 text-sm text-muted-foreground">{copy.lead}</p>

          {mode === "register" && firstRun && (
            <div className="mb-[18px] flex gap-2.5 rounded-md border border-accent-line bg-accent-soft px-3.5 py-3 text-sm text-ink-secondary">
              <ShieldCheck
                className="mt-0.5 size-[18px] shrink-0 text-primary"
                aria-hidden="true"
              />
              <p>
                这是这台部署的第一个账号，会自动成为<b>平台管理员</b>
                ，可以管理账号、模型与提供者、市场上架和计费。
              </p>
            </div>
          )}

          {/* 原型 .lg-err:图标和文字一行居中,间距 8px */}
          {error && (
            // biome-ignore lint/a11y/useSemanticElements: 没有对应的原生「提示」元素,role=alert 让读屏立即播报
            <div
              role="alert"
              className="mb-3.5 flex items-center gap-2 rounded-sm border border-error-line bg-error-surface px-3 py-2.5 text-sm text-destructive"
            >
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">{error}</span>
            </div>
          )}

          {/*
            真正的 <form>:任一输入框回车都能提交,密码管理器也能识别。
            曾经只有密码框监听回车,且没判断输入法组合输入,中文输入法选字时会误提交。
          */}
          <form
            noValidate
            className="flex flex-col gap-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium text-foreground">邮箱</span>
              <Input
                ref={emailRef}
                type="email"
                name="email"
                autoComplete="email"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-11 text-base md:text-[15px]"
                {...field("email")}
              />
              <FieldError id="login-email-error" message={fieldErrors.email} />
            </label>

            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium text-foreground">密码</span>
              <Input
                ref={passwordRef}
                type="password"
                name="password"
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                placeholder={mode === "register" ? "至少 8 位" : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 text-base md:text-[15px]"
                {...field("password")}
              />
              <FieldError id="login-password-error" message={fieldErrors.password} />
            </label>

            {needConfirm && (
              <label className="flex flex-col gap-2">
                <span className="text-sm font-medium text-foreground">再次输入密码</span>
                <Input
                  ref={confirmRef}
                  type="password"
                  name="confirm-password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="h-11 text-base md:text-[15px]"
                  {...field("confirm")}
                />
                <FieldError id="login-confirm-error" message={fieldErrors.confirm} />
              </label>
            )}

            <Button
              type="submit"
              className="owa-sweep mt-1.5 h-[46px] w-full text-[15px]"
              disabled={busy}
            >
              {busy && (
                <span
                  aria-hidden="true"
                  className="size-4 animate-spin rounded-full border-2 border-border border-t-primary"
                />
              )}
              {busy ? "处理中…" : copy.submit}
            </Button>
          </form>

          {firstRun ? null : allowSignup ? (
            <p className="mt-[18px] text-center text-sm text-muted-foreground">
              {mode === "login" ? "还没有账号？" : "已有账号？"}
              <Button
                type="button"
                variant="link"
                className="h-auto rounded-xs px-0 text-sm font-medium no-underline hover:underline active:opacity-70 max-md:min-h-11"
                onClick={() => {
                  setMode(mode === "login" ? "register" : "login");
                  setError(null);
                  setFieldErrors({});
                  setConfirm("");
                }}
              >
                {mode === "login" ? "去注册" : "去登录"}
              </Button>
            </p>
          ) : (
            <p className="mt-[18px] text-center text-sm text-muted-foreground">
              需要账号请联系平台管理员
            </p>
          )}
        </section>
      </div>
    </main>
  );
}

/* 原型 .lg-fe:12px;没有错误时也占一格(高度 0),输入框下方因此多出一个 8px 的间距,和原型同一节奏 */
function FieldError({ id, message }: { id: string; message?: string }) {
  return (
    <span id={message ? id : undefined} className="text-xs leading-[1.6] text-destructive">
      {message}
    </span>
  );
}

/*
 * 主标题逐字模糊渐显(原型 owa.js blurIn):整句共用一个序号,每字 45ms,所以「AI 同事」接在前半句后面浮现;
 * 换行在「减少动态效果」时也保留。读屏读整句。
 */
const HEADLINE: readonly (string | { mark: string } | "\n")[] = [
  "把要做的事，",
  "\n",
  "交给会做事的 ",
  { mark: "AI 同事" },
  "。",
];

function HeadlineBlurIn() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(!matchMedia("(prefers-reduced-motion: reduce)").matches), []);
  let i = 0;
  const chars = (text: string): ReactNode =>
    on
      ? [...text].map((ch, k) =>
          !ch.trim() ? (
            ch
          ) : (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: 字位置固定
              key={k}
              aria-hidden="true"
              className="owa-bt"
              style={{ animationDelay: `${i++ * 45}ms` }}
            >
              {ch}
            </span>
          ),
        )
      : text;
  const label = HEADLINE.map((x) => (typeof x === "string" ? (x === "\n" ? "" : x) : x.mark)).join(
    "",
  );
  return (
    <span aria-label={on ? label : undefined}>
      {HEADLINE.map((x, k) =>
        x === "\n" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: 段落位置固定
          <br key={k} />
        ) : typeof x === "string" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: 段落位置固定
          <span key={k}>{chars(x)}</span>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: 段落位置固定
          <MarkWord key={k}>{chars(x.mark)}</MarkWord>
        ),
      )}
    </span>
  );
}
