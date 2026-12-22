"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

type AnimatedModalProps = {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  children: ReactNode;
  maxWidthClass?: string;
  panelClassName?: string;
  /** Render relative to the viewport instead of the app frame (for sheets over a modal). */
  fixed?: boolean;
};

export function AnimatedModal({
  open,
  onClose,
  ariaLabel,
  children,
  maxWidthClass = "max-w-[392px]",
  panelClassName,
  fixed = false,
}: AnimatedModalProps) {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);
  // 모달을 앱 프레임(또는 fixed 는 viewport)에 포털로 붙인다. 스와이프 트랙처럼
  // transform 이 걸린 조상 안에서는 absolute/fixed 의 기준이 바뀌기 때문이다.
  const portalTarget =
    typeof document === "undefined"
      ? null
      : fixed
        ? document.body
        : (document.querySelector<HTMLElement>("[data-app-frame]") ?? document.body);

  useEffect(() => {
    if (open) {
      setRendered(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setVisible(true);
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }
    setVisible(false);
    const timer = window.setTimeout(() => {
      setRendered(false);
    }, 210);
    return () => window.clearTimeout(timer);
  }, [open]);

  if (!rendered) return null;

  const modal = (
    <div
      className={cn(
        "inset-0 z-50 flex items-center justify-center p-4 transition-all duration-200 ease-out",
        fixed ? "fixed" : "absolute",
        visible
          ? "bg-black/45 opacity-100 backdrop-blur-[2px]"
          : "pointer-events-none bg-black/0 opacity-0 backdrop-blur-0",
      )}
    >
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label={`${ariaLabel} 닫기`}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        className={cn(
          "relative z-[1] flex max-h-[86dvh] w-full min-w-0 max-w-full flex-col overflow-hidden rounded-[28px] bg-white shadow-[0_20px_54px_rgba(0,0,0,0.28)] ring-1 ring-black/[0.06] transition-all duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] dark:bg-[#171A21] dark:ring-white/[0.08]",
          maxWidthClass,
          visible
            ? "translate-y-0 scale-100 opacity-100"
            : "translate-y-2.5 scale-[0.95] opacity-0",
          panelClassName,
        )}
      >
        {children}
      </div>
    </div>
  );

  return portalTarget ? createPortal(modal, portalTarget) : modal;
}
