import { useMemo, useSyncExternalStore } from 'react'
import type { Bot } from '#shared/bot-types'
import { createListenerSet } from '#shared/collections/listener-set'
import { blocksFolderWorkspaceActivation } from '#shared/folder-workspaces/folder-workspace-path-status'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import {
  buildSplitNode,
  findClosedGroupSuccessorId,
  removeGroupLayoutLeaf,
  replaceLeaf,
  updateSplitRatio
} from '#shared/workspace-layout/tab-groups/tab-group-layout-tree'
import type { TabGroupLayoutNode } from '#shared/workspace-layout/tab-groups/tab-types'
import { openBotHome, useBots, useBotsEnabled } from '@/lib/bot-catalog'
import { isBotHostDown, useLiveBotHostIds } from '@/lib/bot-host-views'
import { isSharedBotPlaceholder } from '@/lib/shared-bot-placeholder'
import { botRefKey } from '@/lib/bot-hosts'
import { getRuntimeEnvironmentIdForFolderWorkspace } from '@/lib/workspace/ownership/folder-workspace-runtime-owner'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/workspace/ownership/resolved-worktree-execution-host'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import {
  isWorkspaceOwnedByThisWindow,
  useWindowOwnershipSnapshot
} from '@/lib/workspace/ownership/window-ownership-client'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { useAppStoreFieldsWhen } from '@/store/use-app-store-keys'
import { useShallow } from '@/store/shallow'
import {
  botLandingSplit,
  botTileGrid,
  equalizeBotLayout,
  MAX_BOT_TILES,
  swapBotTilePositions
} from './bot-tile-layout'

export type BotTiling = {
  layout: TabGroupLayoutNode
  bots: ReadonlyMap<string, Bot>
  expanded: boolean
}
export type VisibleBotTiling = BotTiling & { sourceLayout: TabGroupLayoutNode }

const changes = createListenerSet()
let current: BotTiling | null = null

function setTiling(next: BotTiling | null): void {
  current = next
  changes.notify()
}

export function useBotTiling(): BotTiling | null {
  return useSyncExternalStore(changes.subscribe, () => current)
}

export const botWorkspaceId = (bot: Bot): string => folderWorkspaceKey(bot.folderWorkspaceId)

const NONE: readonly Bot[] = []

/** The workbench has one surface per folder key. Never mount a different host's Home in it. */
function useOwnedBots(candidates: readonly Bot[]): readonly Bot[] {
  const ownership = useWindowOwnershipSnapshot()
  return useAppStoreFieldsWhen(
    candidates.length > 0,
    workspaceOwnerKeys,
    useShallow((state) =>
      candidates.filter((bot) => {
        const id = botWorkspaceId(bot)
        return (
          !isSharedBotPlaceholder(bot) &&
          isWorkspaceOwnedByThisWindow(id, bot.hostId, ownership) &&
          getResolvedExecutionHostIdForWorktree(state, id) === bot.hostId
        )
      })
    ),
    NONE
  )
}

/** Keep existing windows visible through a disconnect, but offer only connected bots for new splits. */
export function useTileableBots(candidates: readonly Bot[]): readonly Bot[] {
  const owned = useOwnedBots(candidates)
  const live = useLiveBotHostIds(owned.length > 0)
  return useMemo(() => owned.filter((bot) => live.includes(bot.hostId)), [owned, live])
}

export function useVisibleBotTiling(activeId: string | null): VisibleBotTiling | null {
  const tiling = useBotTiling()
  const enabled = useBotsEnabled() && !!activeId && !!tiling?.bots.has(activeId)
  const roster = useBots(enabled, 'roster')
  const members = useOwnedBots(
    useMemo(
      () =>
        enabled && tiling
          ? roster.filter((bot) => {
              const saved = tiling.bots.get(botWorkspaceId(bot))
              return saved && botRefKey(saved) === botRefKey(bot)
            })
          : NONE,
      [enabled, roster, tiling]
    )
  )
  const visible = useMemo(() => {
    if (!tiling || members.length < 2) {
      return null
    }
    const bots = new Map(members.map((bot) => [botWorkspaceId(bot), bot]))
    let layout = tiling.layout
    for (const id of tiling.bots.keys()) {
      if (!bots.has(id)) {
        layout = removeGroupLayoutLeaf(layout, id)!
      }
    }
    return { layout, bots, expanded: tiling.expanded, sourceLayout: tiling.layout }
  }, [tiling, members])
  return activeId && visible?.bots.has(activeId) ? visible : null
}

function canOpen(bot: Bot): boolean {
  const state = useAppStore.getState()
  const id = botWorkspaceId(bot)
  const { folderWorkspaceId, hostId } = bot
  return (
    !isSharedBotPlaceholder(bot) &&
    !isBotHostDown(hostId) &&
    isWorkspaceOwnedByThisWindow(id, hostId) &&
    getResolvedExecutionHostIdForWorktree(state, id) === hostId &&
    !blocksFolderWorkspaceActivation(
      state.getFreshFolderWorkspacePathStatus(
        { scope: 'folder-workspace', folderWorkspaceId },
        {
          runtimeEnvironmentId: getRuntimeEnvironmentIdForFolderWorkspace(
            state,
            folderWorkspaceId,
            hostId
          )
        }
      )
    )
  )
}

export function focusBotTile(bot: Bot): boolean {
  return useAppStore.getState().activeWorktreeId === botWorkspaceId(bot) || openBotHome(bot)
}

export function tileBots(candidates: readonly Bot[], count: number): boolean {
  if (count < 2 || count > MAX_BOT_TILES) {
    return false
  }
  const activeId = useAppStore.getState().activeWorktreeId
  const bots = new Map<string, Bot>()
  const active = candidates.find((bot) => botWorkspaceId(bot) === activeId)
  for (const bot of candidates) {
    if (bots.size === count) {
      break
    }
    if (canOpen(bot)) {
      bots.set(botWorkspaceId(bot), bot)
    }
  }
  if (bots.size !== count) {
    return false
  }
  if (active && !bots.has(botWorkspaceId(active)) && canOpen(active)) {
    bots.delete([...bots.keys()][count - 1]!)
    bots.set(botWorkspaceId(active), active)
  }
  const first = bots.values().next().value!
  if (!openBotHome((activeId && bots.get(activeId)) || first)) {
    return false
  }
  for (const id of bots.keys()) {
    appStoreActions.ensureWorktreeRootGroup(id)
  }
  setTiling({ bots, layout: botTileGrid([...bots.keys()]), expanded: false })
  return true
}

export function splitBotTile(
  source: Bot,
  groupId: string,
  next: Bot,
  tiling: BotTiling | null
): void {
  const id = botWorkspaceId(source)
  const nextId = botWorkspaceId(next)
  const state = useAppStore.getState()
  const landing = botLandingSplit(state.layoutByWorktree[id], groupId)
  const bots = new Map(tiling?.bots ?? [[id, source]])
  if (
    !landing ||
    state.splitLandingGroupIds[groupId] !== id ||
    bots.size >= MAX_BOT_TILES ||
    bots.has(nextId) ||
    !canOpen(source) ||
    !canOpen(next) ||
    !appStoreActions.closeEmptyGroup(id, groupId)
  ) {
    return
  }
  appStoreActions.ensureWorktreeRootGroup(nextId)
  bots.set(nextId, next)
  const split = buildSplitNode(id, nextId, landing.direction, 'second')
  const branch = { ...split, ratio: landing.ratio }
  setTiling({
    bots,
    layout: tiling ? replaceLeaf(tiling.layout, id, branch) : branch,
    expanded: false
  })
  focusBotTile(next)
}

export function endBotTiling(): void {
  setTiling(null)
}

export function toggleBotTile(tiling: BotTiling, bot: Bot): void {
  if (focusBotTile(bot)) {
    setTiling({ bots: tiling.bots, layout: tiling.layout, expanded: !tiling.expanded })
  }
}

export function swapBotTiles(tiling: VisibleBotTiling, from: string, to: string): void {
  if (
    current?.layout !== tiling.sourceLayout ||
    current.expanded ||
    from === to ||
    !tiling.bots.has(from) ||
    !tiling.bots.has(to)
  ) {
    return
  }
  setTiling({ ...current, layout: swapBotTilePositions(current.layout, from, to) })
}

export function replaceBotTile(tiling: VisibleBotTiling, from: string, next: Bot): boolean {
  const previous = current
  const to = botWorkspaceId(next)
  if (
    previous?.layout !== tiling.sourceLayout ||
    previous.expanded !== tiling.expanded ||
    !tiling.bots.has(from) ||
    previous.bots.has(to) ||
    !canOpen(next) ||
    !openBotHome(next)
  ) {
    return false
  }
  appStoreActions.ensureWorktreeRootGroup(to)
  const bots = new Map(previous.bots)
  bots.delete(from)
  bots.set(to, next)
  setTiling({
    bots,
    layout: replaceLeaf(previous.layout, from, { type: 'leaf', groupId: to }),
    expanded: previous.expanded
  })
  return true
}

export function resizeBotTiles(tiling: VisibleBotTiling, path: string[], ratio: number): void {
  if (current?.layout === tiling.sourceLayout && !current.expanded) {
    setTiling({
      bots: tiling.bots,
      layout: updateSplitRatio(tiling.layout, path, ratio),
      expanded: false
    })
  }
}

export function equalizeBotTiles(tiling: BotTiling): void {
  setTiling({ bots: tiling.bots, layout: equalizeBotLayout(tiling.layout), expanded: false })
}

export function removeBotTile(tiling: BotTiling, id: string): void {
  const successor = findClosedGroupSuccessorId(tiling.layout, id)
  const next = successor && tiling.bots.get(successor)
  if (!next || !focusBotTile(next)) {
    return
  }
  const bots = new Map(tiling.bots)
  bots.delete(id)
  const layout = removeGroupLayoutLeaf(tiling.layout, id)
  setTiling(layout && bots.size > 1 ? { layout, bots, expanded: false } : null)
}
