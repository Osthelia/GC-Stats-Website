import * as React from "react";
import { cn } from "@osthelia/dashboard-ui/lib/utils";
import { Slider as SliderPrimitive } from "radix-ui";

/** One thumb per entry of `value`. `aria-label` names the thumbs, which are what screen readers focus. */
function Slider({ className, value, "aria-label": ariaLabel, ...props }: React.ComponentProps<typeof SliderPrimitive.Root> & { value: number[] }) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      value={value}
      className={cn("relative flex h-5 w-full cursor-pointer touch-none items-center select-none data-[disabled]:opacity-50", className)}
      {...props}
    >
      <SliderPrimitive.Track data-slot="slider-track" className="relative h-1.5 grow overflow-hidden rounded-full bg-muted">
        <SliderPrimitive.Range data-slot="slider-range" className="absolute h-full bg-primary" />
      </SliderPrimitive.Track>
      {value.map((_, index) => (
        <SliderPrimitive.Thumb
          key={index}
          data-slot="slider-thumb"
          aria-label={ariaLabel}
          className="block size-4 shrink-0 rounded-full border border-primary bg-background shadow-xs transition-transform outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-110"
        />
      ))}
    </SliderPrimitive.Root>
  );
}

export { Slider };
