import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-2xl border border-[#E5E8EB] bg-white px-3.5 text-[15px] font-medium tracking-tight tabular-nums text-[#191F28] shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] transition-[border-color,box-shadow,background-color] outline-none placeholder:font-normal placeholder:text-[#B0B8C1] focus-visible:border-[#1F9D6A] focus-visible:ring-3 focus-visible:ring-[#1F9D6A]/15 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-[#F4F5F7] disabled:opacity-50 aria-invalid:border-[#F04452] aria-invalid:ring-3 aria-invalid:ring-[#F04452]/15 dark:border-[#2A303C] dark:bg-[#171A21] dark:text-[#F2F4F6] dark:placeholder:text-[#6B7684] dark:focus-visible:border-[#3DBE86] dark:focus-visible:ring-[#3DBE86]/20 dark:disabled:bg-[#1C212B]",
        className
      )}
      {...props}
    />
  )
}

export { Input }
