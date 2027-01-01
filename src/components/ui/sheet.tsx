"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Ref for the sheet's panel and overlay that plays the closing animation. Most callers close a
 * sheet by unmounting the whole form, so React removes the elements at once. Here the removed
 * element is put back, inert, just until its `data-state=closed` animation ends. It is out of
 * React's hands by then, so its content stays exactly as it was when the sheet closed.
 */
function animateOnRemove(node: HTMLElement | null) {
  if (!node) return;
  return () => {
    const body = node.querySelector<HTMLElement>("[data-sheet-body]");
    const scrollTop = body?.scrollTop ?? 0;
    const { transform, opacity } = getComputedStyle(node);
    // After React's commit, but before the browser paints.
    queueMicrotask(() => {
      if (node.isConnected) return; // the ref was only re-attached (Strict Mode, hidden route)
      node.inert = true;
      // Closed while still opening: leave from where it had got to, not from fully open.
      node.style.transform = transform;
      node.style.opacity = opacity;
      node.dataset.state = "closed";
      document.body.append(node);
      if (body) body.scrollTop = scrollTop;
      // Empty with reduced motion, which removes the element straight away.
      void Promise.allSettled(node.getAnimations().map((animation) => animation.finished)).then(() => node.remove());
    });
  };
}

/**
 * Side panel over the page, for create/edit forms. Slides in from the inline end (right in
 * English, left in Arabic) and back out on close, whether the caller sets `open` to false or
 * unmounts it. Built on Radix Dialog: focus is trapped and Esc closes it.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  size = "md",
  footer,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** "full" covers the whole window (for wide content like the axle drawing beside its tables). */
  size?: "md" | "lg" | "xl" | "full";
  footer?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("masters.common");
  const width = { md: "sm:max-w-lg", lg: "sm:max-w-2xl", xl: "sm:max-w-4xl", full: "border-s-0" }[size];

  // Unmount in the same commit, so the closing panel never shows the caller's reset title or form.
  if (!open) return null;

  return (
    <DialogPrimitive.Root open onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          ref={animateOnRemove}
          className="fixed inset-0 z-40 bg-black/40 data-[state=closed]:animate-overlay-out data-[state=open]:animate-overlay-in"
        />
        <DialogPrimitive.Content
          ref={animateOnRemove}
          className={cn(
            "fixed inset-y-0 end-0 z-50 flex w-full flex-col border-s border-border bg-surface shadow-panel focus:outline-none",
            "data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet-in ltr:[--sheet-offset:100%] rtl:[--sheet-offset:-100%]",
            width,
          )}
        >
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div className="grid gap-0.5">
              <DialogPrimitive.Title className="text-base font-semibold">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="text-xs text-subtle">{description}</DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              className="grid size-8 shrink-0 place-items-center rounded-ctl text-muted-foreground hover:bg-surface-2 hover:text-foreground"
              aria-label={t("close")}
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>
          <div data-sheet-body className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {children}
          </div>
          {footer ? (
            <div className="flex items-center justify-end gap-2 border-t border-border bg-surface px-5 py-3">
              {footer}
            </div>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Small centred dialog, for confirmations and quick-add forms. */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  footer,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-black/40" />
        <DialogPrimitive.Content className="fixed start-1/2 top-1/2 z-[70] grid w-[calc(100%-2rem)] max-w-md -translate-y-1/2 gap-4 rounded-card border border-border bg-surface p-5 shadow-panel focus:outline-none ltr:-translate-x-1/2 rtl:translate-x-1/2">
          <div className="grid gap-1">
            <DialogPrimitive.Title className="text-base font-semibold">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Description className={description ? "text-[13px] text-muted-foreground" : "sr-only"}>
              {description ?? title}
            </DialogPrimitive.Description>
          </div>
          {children}
          {footer ? <div className="flex justify-end gap-2">{footer}</div> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
