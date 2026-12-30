import { useContext } from 'react'
import { Maximize2, Minimize2, PanelsTopLeft, Square, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut
} from '@/components/ui/dropdown-menu'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import {
  useOptionalShortcutLabel,
  useShortcutKeyComboDetails
} from '@/lib/keyboard/useShortcutLabel'
import { BotTileContext, type BotTile } from './BotTileContext'
import { BotTilePicker } from './BotTilePicker'
import {
  botWorkspaceId,
  endBotTiling,
  equalizeBotTiles,
  removeBotTile,
  toggleBotTile
} from '@/components/bots/tiling/bot-tiling'

function useExpandLabel(expanded: boolean): string {
  const t = useTranslate()
  return expanded
    ? t('bots.tiling.restore', 'Restore tiles')
    : t('auto.components.terminal.pane.TerminalContextMenu.925f49f210', 'Expand Pane')
}

export function BotTileControls({ tile }: { tile: BotTile }): React.JSX.Element {
  const { tiling, bot } = tile
  const label = useExpandLabel(tiling.expanded)
  const [shortcut] = useShortcutKeyComboDetails('terminal.expandPane')
  const Icon = tiling.expanded ? Minimize2 : Maximize2
  return (
    <div className="titlebar-no-drag flex shrink-0 items-center">
      <BotTilePicker tile={tile} />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label={label}
            data-bot-tile-expand=""
            onClick={() => toggleBotTile(tiling, bot)}
          >
            <Icon className="size-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={4}>
          <span className="inline-flex items-center gap-1.5">
            {label} · {bot.name}
            {shortcut ? <ShortcutKeyCombo {...shortcut} size="compact" /> : null}
          </span>
        </TooltipContent>
      </Tooltip>
    </div>
  )
}

export function BotTileChatMenuItems(): React.JSX.Element | null {
  const tile = useContext(BotTileContext)
  return tile ? <TileActions tile={tile} /> : null
}

function TileActions({ tile: { bot, tiling } }: { tile: BotTile }): React.JSX.Element {
  const t = useTranslate()
  const label = useExpandLabel(tiling.expanded)
  const expand = useOptionalShortcutLabel('terminal.expandPane')
  const equalize = useOptionalShortcutLabel('terminal.equalizePaneSizes')
  return (
    <>
      <DropdownMenuItem onSelect={() => toggleBotTile(tiling, bot)}>
        {tiling.expanded ? <Minimize2 /> : <Maximize2 />}
        {label}
        {expand ? <DropdownMenuShortcut>{expand}</DropdownMenuShortcut> : null}
      </DropdownMenuItem>
      {!tiling.expanded ? (
        <DropdownMenuItem onSelect={() => equalizeBotTiles(tiling)}>
          <PanelsTopLeft />
          {t('auto.components.terminal.pane.TerminalContextMenu.06c2b0f043', 'Equalize Panes')}
          {equalize ? <DropdownMenuShortcut>{equalize}</DropdownMenuShortcut> : null}
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => removeBotTile(tiling, botWorkspaceId(bot))}>
        <X />
        {t('bots.tiling.remove', 'Remove from tiles')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={endBotTiling}>
        <Square />
        {t('bots.tiling.single', 'Return to single view')}
      </DropdownMenuItem>
    </>
  )
}
