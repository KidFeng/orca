import type { PointerEvent as ReactPointerEvent } from 'react'
import { acquireWebviewsDragPassthrough } from '@/lib/browser/guest/webview-drag-passthrough'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { TAB_DRAG_ACTIVATION_DISTANCE_PX } from '@/components/tab-group/drag/useTabDragSplit'
import type { BotTile } from './BotTileContext'
import { botWorkspaceId, swapBotTiles } from '@/components/bots/tiling/bot-tiling'

export function beginBotTileDrag(
  event: ReactPointerEvent<HTMLDivElement>,
  { bot, tiling }: BotTile
): AbortController | undefined {
  const source = event.currentTarget
  const handle = event.target
  if (
    tiling.expanded ||
    event.button !== 0 ||
    event.ctrlKey ||
    !(handle instanceof Element) ||
    !source.contains(handle) ||
    !handle.closest(
      '[data-bot-tile-grip], [data-pinned-home-slot] [data-tab-id], [data-bot-home]'
    ) ||
    handle.closest('input, textarea, [contenteditable="true"], button:not([data-bot-tile-grip])')
  ) {
    return
  }
  const { pointerId, clientX, clientY } = event
  const controller = new AbortController()
  const options = { capture: true, signal: controller.signal }
  let releaseGuests: (() => void) | undefined
  let target: HTMLElement | null = null

  function targetAt(pointer: PointerEvent): HTMLElement | null {
    const tile = source.ownerDocument
      .elementFromPoint(pointer.clientX, pointer.clientY)
      ?.closest<HTMLElement>('[data-bot-tile]')
    return tile && tile !== source && tile.parentElement === source.parentElement ? tile : null
  }

  function move(pointer: PointerEvent): void {
    if (pointer.pointerId !== pointerId) {
      return
    }
    if ((pointer.buttons & 1) === 0) {
      cancel()
      return
    }
    if (!releaseGuests) {
      const distance = Math.hypot(pointer.clientX - clientX, pointer.clientY - clientY)
      if (distance < TAB_DRAG_ACTIVATION_DISTANCE_PX) {
        return
      }
      // Capture only after the tab's click threshold, so normal Home clicks and renaming still work.
      source.setPointerCapture(pointerId)
      releaseGuests = acquireWebviewsDragPassthrough()
      source.setAttribute('data-bot-tile-dragging', '')
    }
    const next = targetAt(pointer)
    if (target !== next) {
      target?.removeAttribute('data-bot-tile-drop')
      target = next
      target?.setAttribute('data-bot-tile-drop', '')
    }
  }

  function end(pointer: PointerEvent): void {
    // Touch transfers implicit capture from a header child to the tile.
    if (
      pointer.pointerId !== pointerId ||
      (pointer.type === 'lostpointercapture' && pointer.target !== source)
    ) {
      return
    }
    const to =
      releaseGuests && pointer.type === 'pointerup'
        ? targetAt(pointer)?.dataset.workspaceSurfaceId
        : undefined
    controller.abort()
    if (to) {
      swapBotTiles(tiling, botWorkspaceId(bot), to)
    }
  }

  function cancel(): void {
    controller.abort()
  }
  function onKeyDown(key: KeyboardEvent): void {
    if (key.key === 'Escape') {
      key.preventDefault()
      key.stopImmediatePropagation()
      cancel()
    }
  }

  controller.signal.addEventListener(
    'abort',
    () => {
      removeAppKeyListener('keydown', onKeyDown)
      target?.removeAttribute('data-bot-tile-drop')
      source.removeAttribute('data-bot-tile-dragging')
      releaseGuests?.()
      if (source.hasPointerCapture(pointerId)) {
        source.releasePointerCapture(pointerId)
      }
    },
    { once: true }
  )
  addAppKeyListener('keydown', onKeyDown, { first: true })
  source.addEventListener('lostpointercapture', end, { signal: controller.signal })
  window.addEventListener('pointermove', move, options)
  window.addEventListener('pointerup', end, options)
  window.addEventListener('pointercancel', end, options)
  window.addEventListener('contextmenu', cancel, options)
  window.addEventListener('blur', cancel, { signal: controller.signal })
  return controller
}
