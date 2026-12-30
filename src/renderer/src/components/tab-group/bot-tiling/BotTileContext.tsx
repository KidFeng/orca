import { createContext, useMemo, type ReactNode } from 'react'
import type { Bot } from '#shared/bot-types'
import {
  ALL_OUTER_EDGES,
  resolveTabGroupEdgesById,
  type TabGroupEdgeTouch
} from '@/components/tab-group/panel/tab-group-frame'
import type { VisibleBotTiling } from '@/components/bots/tiling/bot-tiling'

export type BotTile = {
  bot: Bot
  tiling: VisibleBotTiling
  focused: boolean
  edges: TabGroupEdgeTouch
}

export const BotTileContext = createContext<BotTile | null>(null)

export function BotTileProvider({
  tiling,
  id,
  focused,
  children
}: {
  tiling: VisibleBotTiling | null
  id: string
  focused: boolean
  children: ReactNode
}): React.JSX.Element {
  const tile = useMemo(() => {
    const bot = tiling?.bots.get(id)
    if (!tiling || !bot) {
      return null
    }
    const edges = tiling.expanded
      ? ALL_OUTER_EDGES
      : resolveTabGroupEdgesById(tiling.layout).get(id)!
    return { bot, tiling, focused, edges }
  }, [tiling, id, focused])
  return <BotTileContext value={tile}>{children}</BotTileContext>
}
