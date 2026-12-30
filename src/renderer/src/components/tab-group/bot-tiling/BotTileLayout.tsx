import { useCallback, useContext } from 'react'
import { appStoreActions } from '@/store/actions'
import type { TabGroupLayoutNode } from '#shared/workspace-layout/tab-groups/tab-types'
import {
  registerTabGroupBody,
  subscribeTabGroupBodyRect
} from '@/components/tab-group/retained-pane/tab-group-body-geometry'
import { ResizeHandle } from '@/components/pane-resize/PaneSplitResizeHandle'
import { resizeBotTiles, type VisibleBotTiling } from '@/components/bots/tiling/bot-tiling'
import { BotTileContext } from './BotTileContext'
import './bot-tiles.css'

const slotId = (id: string): string => `bot-tile:${id}`

/** Only the lightweight slots move in the split tree. Live workspaces keep their DOM and editors. */
export function useBotTilePosition(worktreeId: string) {
  const tile = useContext(BotTileContext)
  const positioned = !!tile && !(tile.tiling.expanded && tile.focused)
  return useCallback(
    (node: HTMLDivElement | null) => {
      if (!positioned || !node?.parentElement) {
        return
      }
      const stop = subscribeTabGroupBodyRect(slotId(worktreeId), node.parentElement, (rect) => {
        if (rect) {
          const { top, left, width, height } = rect
          Object.assign(node.style, {
            top: `${top}px`,
            left: `${left}px`,
            width: `${width}px`,
            height: `${height}px`
          })
        }
      })
      return () => {
        stop()
        Object.assign(node.style, { top: '', left: '', width: '', height: '' })
      }
    },
    [positioned, worktreeId]
  )
}

function TileSlot({ id }: { id: string }): React.JSX.Element {
  const register = useCallback(
    (node: HTMLDivElement | null) => (node ? registerTabGroupBody(slotId(id), node) : undefined),
    [id]
  )
  return <div className="min-h-0 min-w-0 flex-1" ref={register} />
}

function Split({
  tiling,
  node,
  path
}: {
  tiling: VisibleBotTiling
  node: TabGroupLayoutNode
  path: string[]
}): React.JSX.Element {
  if (node.type === 'leaf') {
    return <TileSlot id={node.groupId} />
  }
  const ratio = node.ratio ?? 0.5
  return (
    <div
      className="flex min-h-0 min-w-0 flex-1"
      style={{ flexDirection: node.direction === 'horizontal' ? 'row' : 'column' }}
    >
      <div className="flex min-h-0 min-w-0" style={{ flex: `${ratio} 1 0%` }}>
        <Split tiling={tiling} node={node.first} path={[...path, 'first']} />
      </div>
      <ResizeHandle
        gutter
        direction={node.direction}
        ratio={ratio}
        onResizeStart={() => appStoreActions.recordFeatureInteraction('terminal-panes')}
        onRatioChange={(next) => resizeBotTiles(tiling, path, next)}
      />
      <div className="flex min-h-0 min-w-0" style={{ flex: `${1 - ratio} 1 0%` }}>
        <Split tiling={tiling} node={node.second} path={[...path, 'second']} />
      </div>
    </div>
  )
}

export function BotTileLayout({ tiling }: { tiling: VisibleBotTiling }): React.JSX.Element {
  return (
    <div
      className={tiling.expanded ? 'invisible absolute inset-0 flex' : 'absolute inset-0 flex'}
      inert={tiling.expanded}
    >
      <Split tiling={tiling} node={tiling.layout} path={[]} />
    </div>
  )
}
