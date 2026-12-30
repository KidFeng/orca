import {
  useLayoutEffect,
  useRef,
  type HTMLAttributes,
  type KeyboardEvent,
  type SyntheticEvent
} from 'react'
import { keybindingMatchesAction } from '#shared/keybindings/matching'
import {
  shortcutProducesText,
  textInputOwnsComposition
} from '#shared/keybindings/text-input-shortcut-policy'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import { isEditableTarget } from '@/lib/text-input/focus/editable-target'
import { useAppStore } from '@/store'
import type { BotTile } from './BotTileContext'
import { beginBotTileDrag } from './bot-tile-drag'
import { equalizeBotTiles, focusBotTile, toggleBotTile } from '@/components/bots/tiling/bot-tiling'

export function useBotTileHandlers(
  tile: BotTile | null
): HTMLAttributes<HTMLDivElement> | undefined {
  const drag = useRef<AbortController | undefined>(undefined)
  useLayoutEffect(
    () => () => drag.current?.abort(),
    [tile?.tiling.sourceLayout, tile?.tiling.expanded]
  )
  if (!tile) {
    return
  }
  const { bot, focused, tiling } = tile
  const activate = (event: SyntheticEvent<HTMLDivElement>): void => {
    // Activating a workspace can redirect keyboard focus from the picker to its composer.
    if (
      event.target instanceof Element &&
      event.target.closest('[data-bot-tile-grip], [data-bot-tile-picker]')
    ) {
      return
    }
    if (!focused && !focusBotTile(bot)) {
      event.preventDefault()
      event.stopPropagation()
    }
  }
  const keyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const input = event.nativeEvent
    const platform = getShortcutPlatform()
    if (
      !focused ||
      event.defaultPrevented ||
      event.repeat ||
      textInputOwnsComposition(input) ||
      !(event.target instanceof Element) ||
      !event.currentTarget.contains(event.target) ||
      !event.target.closest('[data-native-chat-root], [data-tab-group-strip-id]') ||
      (shortcutProducesText(input, platform) && isEditableTarget(event.target))
    ) {
      return
    }
    const { keybindings } = useAppStore.getState()
    if (keybindingMatchesAction('terminal.expandPane', input, platform, keybindings)) {
      toggleBotTile(tiling, bot)
    } else if (
      !tiling.expanded &&
      keybindingMatchesAction('terminal.equalizePaneSizes', input, platform, keybindings)
    ) {
      equalizeBotTiles(tiling)
    } else {
      return
    }
    event.preventDefault()
    event.stopPropagation()
  }
  return {
    role: 'region',
    'aria-label': bot.name,
    onPointerDownCapture: (event) => {
      activate(event)
      if (!event.defaultPrevented && event.isPrimary) {
        drag.current?.abort()
        drag.current = beginBotTileDrag(event, tile)
      }
    },
    onFocusCapture: activate,
    onKeyDownCapture: keyDown
  }
}
