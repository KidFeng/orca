import { useMemo } from 'react'
import { Grid2X2, LayoutGrid, Square } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ContextMenuItem } from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { botRefKey } from '@/lib/bot-hosts'
import type { BotSidebarSelectionEntry } from '../sidebar/ordering/use-bot-sidebar-selection'
import { MAX_BOT_TILES } from './bot-tile-layout'
import { endBotTiling, tileBots, useBotTiling, useTileableBots } from './bot-tiling'

function useTileChoices(entries: readonly BotSidebarSelectionEntry[]) {
  const t = useTranslate()
  const candidates = useMemo(
    () => entries.flatMap((entry) => (entry.kind === 'bot' ? [entry.bot] : [])),
    [entries]
  )
  const bots = useTileableBots(candidates)
  const open = (count: number, onOpened?: () => void, selected = false): void => {
    if (tileBots(bots, count, selected)) {
      onOpened?.()
    } else {
      toast.error(
        t('bots.tiling.unavailable', 'Some bots are unavailable. Choose other bots and try again.')
      )
    }
  }
  return { bots, open }
}

export function TileSelectedBots({
  entries,
  onOpened
}: {
  entries: readonly BotSidebarSelectionEntry[]
  onOpened?: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const { bots, open } = useTileChoices(entries)
  if (bots.length < 2 || bots.length > MAX_BOT_TILES || bots.length !== entries.length) {
    return null
  }
  return (
    <ContextMenuItem onSelect={() => open(bots.length, onOpened, true)}>
      <LayoutGrid />
      {t('bots.tiling.selected', 'Tile selected bots')}
    </ContextMenuItem>
  )
}

export function BotTilingMenu({
  entries,
  savedEntries,
  onOpened
}: {
  entries: readonly BotSidebarSelectionEntry[]
  savedEntries: readonly BotSidebarSelectionEntry[]
  onOpened: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const { active: tiling, presets } = useBotTiling()
  const choices = useMemo(() => {
    if (!presets.size || entries.length === savedEntries.length) {
      return entries
    }
    // Folding a folder must not replace bots in a saved layout.
    const remembered = new Set([...presets.values()].flatMap((plan) => [...plan.refs.values()]))
    const listed = new Set(entries.map((entry) => entry.id))
    const hidden = savedEntries.filter(
      (entry) =>
        entry.kind === 'bot' && !listed.has(entry.id) && remembered.has(botRefKey(entry.bot))
    )
    return [...entries, ...hidden]
  }, [entries, savedEntries, presets])
  const { bots, open } = useTileChoices(choices)
  if (!tiling && bots.length < 2) {
    return null
  }
  const title = t('bots.tiling.title', 'Tile bots')
  const sizes = [...new Set([2, 4, 6, 9, MAX_BOT_TILES, bots.length, ...presets.keys()])]
    .filter((size) => size >= 2 && size <= bots.length && size <= MAX_BOT_TILES)
    .sort((a, b) => a - b)
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="muted-field-icon"
              size="icon-xs"
              className="shrink-0"
              aria-label={title}
              data-bot-tiling-menu=""
            >
              <LayoutGrid className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={4}>
          {title}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end">
        {sizes.map((count) => {
          const columns = Math.ceil(Math.sqrt(count))
          const rows = Math.ceil(count / columns)
          return (
            <DropdownMenuItem key={count} onSelect={() => open(count, onOpened)}>
              <Grid2X2 />
              {t('bots.tiling.count', 'Tile {{count}} bots', { count })}
              {presets.has(count) ? (
                <span className="ml-auto pl-4 text-xs text-muted-foreground">
                  {t('bots.tiling.previous', 'Last layout')}
                </span>
              ) : columns * rows === count ? (
                <span className="ml-auto pl-4 text-xs tabular-nums text-muted-foreground">
                  {columns} × {rows}
                </span>
              ) : null}
            </DropdownMenuItem>
          )
        })}
        {tiling ? (
          <>
            {sizes.length ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem onSelect={endBotTiling}>
              <Square />
              {t('bots.tiling.single', 'Return to single view')}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
