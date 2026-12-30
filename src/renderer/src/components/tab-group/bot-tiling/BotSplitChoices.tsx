import { useContext } from 'react'
import { CommandGroup, CommandItem } from '@/components/ui/command'
import {
  landingQueryMatches,
  useLandingResultsChange
} from '@/components/tab-group/landing/split-pane-landing-item'
import { useTranslate } from '@/i18n/use-translate'
import { useBots } from '@/lib/bot-catalog'
import { botRefKey } from '@/lib/bot-hosts'
import { useWorkspaceAgent } from '@/lib/bots/workspaces/bot-workspace'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import { BotAvatar } from '@/components/bots/avatars/BotAvatar'
import { botLandingSplit, MAX_BOT_TILES } from '@/components/bots/tiling/bot-tile-layout'
import { BotTileContext } from './BotTileContext'
import { botWorkspaceId, splitBotTile, useTileableBots } from '@/components/bots/tiling/bot-tiling'

type BotSplitChoiceProps = {
  worktreeId: string
  groupId: string
  query: string
  onResultsChange: () => void
}

export function BotSplitChoices(props: BotSplitChoiceProps): React.JSX.Element | null {
  const workspace = useWorkspaceAgent(props.worktreeId)
  return workspace?.isOwnWorkspace ? <BotHomeChoices {...props} /> : null
}

function BotHomeChoices({
  worktreeId,
  groupId,
  query,
  onResultsChange
}: BotSplitChoiceProps): React.JSX.Element | null {
  const t = useTranslate()
  const tile = useContext(BotTileContext)
  const split = useAppStoreEntry('layoutByWorktree', worktreeId, (layout) =>
    botLandingSplit(layout, groupId)
  )
  const enabled = !!split && (!tile || tile.tiling.bots.size < MAX_BOT_TILES)
  const roster = useBots(enabled, 'roster')
  const available = useTileableBots(roster)
  const source = available.find((bot) => botWorkspaceId(bot) === worktreeId)
  const choices = available.filter((bot) => {
    const id = botWorkspaceId(bot)
    return (
      !!source &&
      id !== worktreeId &&
      !tile?.tiling.bots.has(id) &&
      landingQueryMatches(bot.name, query)
    )
  })
  useLandingResultsChange(choices.map(botRefKey), onResultsChange)
  if (!source || !choices.length) {
    return null
  }
  return (
    <CommandGroup heading={t('bots.section.title', 'Bots')}>
      {choices.map((bot) => (
        <CommandItem
          key={botRefKey(bot)}
          value={`bot:${botRefKey(bot)}`}
          selection="palette"
          onSelect={() => splitBotTile(source, groupId, bot, tile?.tiling ?? null)}
        >
          <BotAvatar bot={bot} className="size-4 rounded-sm text-3xs" />
          <span className="min-w-0 flex-1 truncate">{bot.name}</span>
        </CommandItem>
      ))}
    </CommandGroup>
  )
}
