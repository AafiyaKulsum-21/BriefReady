export type MenuPosition = { top: number; left: number }

/**
 * Fixed coordinates for a menu that belongs to a control in the header.
 *
 * The header nav scrolls sideways on a narrow screen, and a scrolling box
 * clips an absolutely positioned child. A fixed menu escapes that clip, so the
 * Download and Share menus stay visible at 360 px.
 */
export function menuPositionFor(trigger: HTMLElement | null, width: number, height = 96): MenuPosition | undefined {
  if (!trigger || typeof window === 'undefined') return undefined
  const rect = trigger.getBoundingClientRect()
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
  const below = rect.bottom + 4
  const top = below + height <= window.innerHeight ? below : Math.max(8, rect.top - height - 4)
  return { top, left }
}
