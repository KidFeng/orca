import { useState } from 'react'
import { GripVertical, Replace } from 'lucide-react'
import { toast } from 'sonner'
import type { Bot } from '#shared/bot-types'
import { collectTabGroupLayoutGroupIds } from '#shared/workspace-layout/tab-groups/tab-group-moves'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { landingQueryMatches } from '@/components/tab-group/landing/split-pane-landing-item'
import { useTranslate } from '@/i18n/use-translate'
import { useBots } from '@/lib/bot-catalog'
import { botRefKey } from '@/lib/bot-hosts'
import { BotAvatar } from '@/components/bots/avatars/BotAvatar'
import { BotMentionHostBadge } from '@/components/bots/hosts/BotMentionHostBadge'
import { useBotHostLabels } from '@/components/bots/hosts/use-bot-host-label'
import type { BotTile } from './BotTileContext'
import {
  botWorkspaceId,
  replaceBotTile,
  swapBotTiles,
  useTileableBots
} from '@/components/bots/tiling/bot-tiling'

function BotTileChoices({
  tile: { bot, tiling },
  onClose
}: {
  tile: BotTile
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const roster = useBots(true, 'roster')
  const available = useTileableBots(roster)
  const hosts = useBotHostLabels(roster.map((entry) => entry.hostId))
  const from = botWorkspaceId(bot)
  const tiled = collectTabGroupLayoutGroupIds(tiling.sourceLayout)
  const replacements = available.filter((entry) => !tiled.has(botWorkspaceId(entry)))
  const swaps = tiling.expanded
    ? []
    : [...tiled].flatMap((id) => {
        const other = tiling.bots.get(id)
        return other && id !== from ? [other] : []
      })

  function choice(other: Bot): React.JSX.Element {
    const host = hosts.get(other.hostId)
    const id = botWorkspaceId(other)
    const key = botRefKey(other)
    return (
      <CommandItem
        key={key}
        value={key}
        keywords={host ? [other.name, host] : [other.name]}
        onSelect={() => {
          if (tiled.has(id)) {
            swapBotTiles(tiling, from, id)
          } else if (!replaceBotTile(tiling, from, other)) {
            toast.error(
              t(
                'bots.tiling.unavailable',
                'Some bots are unavailable. Choose other bots and try again.'
              )
            )
            return
          }
          onClose()
        }}
      >
        <BotAvatar bot={other} className="size-4 rounded-sm text-3xs" />
        <span className="min-w-0 flex-1 truncate">{other.name}</span>
        <BotMentionHostBadge label={host} inline />
      </CommandItem>
    )
  }

  return (
    <Command
      filter={(_, query, keywords) =>
        keywords?.some((word) => landingQueryMatches(word, query)) ? 1 : 0
      }
    >
      <CommandInput variant="picker" placeholder={t('bots.tiling.search', 'Search bots…')} />
      <CommandList className="min-h-0 max-h-72">
        <CommandEmpty>
          {replacements.length || swaps.length
            ? t('bots.tiling.noMatch', 'No matching bots')
            : t('bots.tiling.noOther', 'No other bots available')}
        </CommandEmpty>
        {replacements.length > 0 ? (
          <CommandGroup heading={t('bots.tiling.replace', 'Replace bot in this pane')}>
            {replacements.map(choice)}
          </CommandGroup>
        ) : null}
        {swaps.length > 0 ? (
          <CommandGroup heading={t('bots.tiling.swap', 'Swap position with')}>
            {swaps.map(choice)}
          </CommandGroup>
        ) : null}
      </CommandList>
    </Command>
  )
}

export function BotTilePicker({ tile }: { tile: BotTile }): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const expanded = tile.tiling.expanded
  const Icon = expanded ? Replace : GripVertical
  const label = expanded
    ? t('bots.tiling.replace', 'Replace bot in this pane')
    : t('bots.tiling.choose', 'Replace or swap bots')
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-xs"
              className={expanded ? undefined : 'w-5 touch-none cursor-grab active:cursor-grabbing'}
              aria-label={label}
              data-bot-tile-grip={expanded ? undefined : ''}
              data-bot-tile-replace={expanded ? '' : undefined}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  setOpen(true)
                }
              }}
            >
              <Icon className="size-3.5" />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={4}>
          {expanded
            ? label
            : t('bots.tiling.drag', 'Drag to swap positions, or click to choose a bot')}
        </TooltipContent>
      </Tooltip>
      <PopoverContent
        data-bot-tile-picker=""
        aria-label={label}
        align="end"
        tone="panel"
        wheelScroll
        className="flex max-h-(--radix-popover-content-available-height) w-64 max-w-(--radix-popover-content-available-width) flex-col"
      >
        <BotTileChoices tile={tile} onClose={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  )
}
