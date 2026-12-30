import type {
  TabGroupLayoutNode,
  TabGroupSplitDirection
} from '#shared/workspace-layout/tab-groups/tab-types'
import { translate } from '@/i18n/i18n'

export const MAX_BOT_TILES = 12

type Split = Extract<TabGroupLayoutNode, { type: 'split' }>

export function botLandingSplit(
  layout: TabGroupLayoutNode | undefined,
  groupId: string
): Split | null {
  if (layout?.type !== 'split') {
    return null
  }
  if (layout.second.type === 'leaf' && layout.second.groupId === groupId) {
    return layout
  }
  return botLandingSplit(layout.first, groupId) ?? botLandingSplit(layout.second, groupId)
}

export function swapBotTilePositions(
  node: TabGroupLayoutNode,
  from: string,
  to: string
): TabGroupLayoutNode {
  if (node.type === 'leaf') {
    if (node.groupId === from) {
      return { ...node, groupId: to }
    }
    return node.groupId === to ? { ...node, groupId: from } : node
  }
  const first = swapBotTilePositions(node.first, from, to)
  const second = swapBotTilePositions(node.second, from, to)
  return first === node.first && second === node.second ? node : { ...node, first, second }
}

/** A missing host can temporarily collapse a branch. Resize its visible descendants in the full tree. */
export function botTileSourcePath(
  root: TabGroupLayoutNode,
  visible: ReadonlyMap<string, unknown>,
  path: string[]
): string[] {
  const present = (node: TabGroupLayoutNode): boolean =>
    node.type === 'leaf' ? visible.has(node.groupId) : present(node.first) || present(node.second)
  const result: string[] = []
  let node = root
  let index = 0
  while (node.type === 'split') {
    const side = !present(node.first) ? 'second' : !present(node.second) ? 'first' : path[index++]
    if (side !== 'first' && side !== 'second') {
      break
    }
    result.push(side)
    node = node[side]
  }
  return result
}

/** A perpendicular split occupies one slot along its parent's axis. */
export function equalizeBotLayout(layout: TabGroupLayoutNode): TabGroupLayoutNode {
  function balance(
    node: TabGroupLayoutNode,
    parent?: TabGroupSplitDirection
  ): {
    node: TabGroupLayoutNode
    weight: number
  } {
    if (node.type === 'leaf') {
      return { node, weight: 1 }
    }
    const first = balance(node.first, node.direction)
    const second = balance(node.second, node.direction)
    const total = first.weight + second.weight
    return {
      node: { ...node, first: first.node, second: second.node, ratio: first.weight / total },
      weight: node.direction === parent ? total : 1
    }
  }
  return balance(layout).node
}

function joinTiles(
  nodes: TabGroupLayoutNode[],
  direction: TabGroupSplitDirection
): TabGroupLayoutNode {
  if (nodes.length === 1) {
    return nodes[0]!
  }
  const mid = Math.ceil(nodes.length / 2)
  return {
    type: 'split',
    direction,
    ratio: mid / nodes.length,
    first: joinTiles(nodes.slice(0, mid), direction),
    second: joinTiles(nodes.slice(mid), direction)
  }
}

/** The same split tree as a project, with a whole Bot workspace at each leaf. */
export function botTileGrid(ids: readonly string[]): TabGroupLayoutNode {
  if (ids.length < 2 || ids.length > MAX_BOT_TILES) {
    throw new RangeError(
      translate('bots.tiling.invalidCount', 'Select between 2 and {{max}} bots to tile.', {
        max: MAX_BOT_TILES
      })
    )
  }
  const rows = Math.ceil(ids.length / Math.ceil(Math.sqrt(ids.length)))
  const rowNodes: TabGroupLayoutNode[] = []
  let start = 0
  for (let i = 0; i < rows; i++) {
    const end = start + Math.ceil((ids.length - start) / (rows - i))
    rowNodes.push(
      joinTiles(
        ids.slice(start, end).map((groupId) => ({ type: 'leaf', groupId })),
        'horizontal'
      )
    )
    start = end
  }
  return joinTiles(rowNodes, 'vertical')
}
