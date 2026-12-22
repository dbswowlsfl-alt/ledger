import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-xl border border-transparent bg-[#F2F4F6] px-3.5 text-[15px] font-medium tracking-tight tabular-nums text-[#111418] transition-[border-color,box-shadow,background-color] outline-none placeholder:font-normal placeholder:text-[#B0B8C1] focus-visible:border-[#0D8A63] focus-visible:bg-white focus-visible:ring-3 focus-visible:ring-[#0D8A63]/15 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-[#F2F4F6] disabled:opacity-50 aria-invalid:border-[#F04452] aria-invalid:ring-3 aria-invalid:ring-[#F04452]/15 dark:bg-[#1B222D] dark:text-[#E8EDF2] dark:placeholder:text-[#6B7684] dark:focus-visible:border-[#14B88A] dark:focus-visible:bg-[#12171F] dark:focus-visible:ring-[#14B88A]/20 dark:disabled:bg-[#1B222D]",
        className
      )}
      {...props}
    />
  )
}

export { Input }
