import { cn } from "@/lib/utils"

/** 加载占位的灰条(原型 .owa-skel-bar):浅灰到更浅的光带扫过;页面上有它时顶部进度条会走(见 LoadProgress) */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("owa-skel rounded-xs", className)}
      {...props}
    />
  )
}

export { Skeleton }
