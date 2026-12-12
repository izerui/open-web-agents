import { cn } from "@/lib/utils";
import type { priceRows } from "./model-shared";

/**
 * 价目单元格(原型 .am-cost):每个计量项一行,13px、行高 1.5;
 * 计量项名和「/ 单位」用次要色,数值用正文色,售价数值加粗。
 */
export function PriceLines({
  rows,
  pick,
  bold = false,
  className,
}: {
  rows: ReturnType<typeof priceRows>;
  pick: "costYuan" | "saleCredits";
  bold?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("text-[13px] leading-normal whitespace-nowrap", className)}>
      {rows.map((r) => (
        <div key={r.meter}>
          <span className="text-muted-foreground">{r.item}</span>{" "}
          <span className={cn(bold && "font-bold")}>{r[pick] ?? "—"}</span>
          <span className="text-muted-foreground"> / {r.unit}</span>
        </div>
      ))}
    </div>
  );
}
