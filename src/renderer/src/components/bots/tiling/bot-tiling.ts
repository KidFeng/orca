import { useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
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
  botTileSourcePath,
  equalizeBotLayout,
  MAX_BOT_TILES,
  swapBotTilePositions
} from './bot-tile-layout'
import {
  readBotTileMemory,
  saveBotTileMemory,
  type BotTileMemory,
  type BotTilePlan
} from './bot-tile-storage'

export type VisibleBotTiling = {
  layout: TabGroupLayoutNode
  sourceLayout: TabGroupLayoutNode
  bots: ReadonlyMap<string, Bot>
  expanded: boolean
}

const changes = createListenerSet()
let memory: BotTileMemory = { active: null, presets: new Map() }
let loaded = false

function loadTiling(): void {
  if (!loaded) {
    loaded = true
    memory = readBotTileMemory()
    changes.notify()
  }
}

function setTiling(active: BotTileMemory['active']): void {
  loadTiling()
  const changed = active?.layout !== memory.active?.layout
  const presets =
    changed && active
      ? new Map(memory.presets).set(active.refs.size, { layout: active.layout, refs: active.refs })
      : memory.presets
  memory = { active, presets }
  if (changed) {
    saveBotTileMemory(memory)
  }
  changes.notify()
}

export function useBotTiling(): BotTileMemory {
  useLayoutEffect(loadTiling, [])
  return useSyncExternalStore(changes.subscribe, () => memory)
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
  const { active: tiling } = useBotTiling()
  const enabled = useBotsEnabled() && !!activeId && !!tiling?.refs.has(activeId)
  const roster = useBots(enabled, 'roster')
  const refs = tiling?.refs
  const members = useOwnedBots(
    useMemo(
      () =>
        enabled && refs
          ? roster.filter((bot) => refs.get(botWorkspaceId(bot)) === botRefKey(bot))
          : NONE,
      [enabled, roster, refs]
    )
  )
  useLayoutEffect(() => {
    if (members.length >= 2 && members.some((bot) => botWorkspaceId(bot) === activeId)) {
      for (const bot of members) {
        appStoreActions.ensureWorktreeRootGroup(botWorkspaceId(bot))
      }
    }
  }, [activeId, members])
  const visible = useMemo(() => {
    if (!tiling || members.length < 2) {
      return null
    }
    const bots = new Map(members.map((bot) => [botWorkspaceId(bot), bot]))
    let layout = tiling.layout
    for (const id of tiling.refs.keys()) {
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

function layoutForBots(
  preset: BotTilePlan | undefined,
  bots: ReadonlyMap<string, Bot>
): TabGroupLayoutNode {
  if (!preset) {
    return botTileGrid([...bots.keys()])
  }
  let layout = preset.layout
  const added = [...bots.keys()].filter((id) => !preset.refs.has(id))
  for (const id of preset.refs.keys()) {
    if (!bots.has(id)) {
      layout = replaceLeaf(layout, id, { type: 'leaf', groupId: added.shift()! })
    }
  }
  return layout
}

export function tileBots(candidates: readonly Bot[], count: number, selected = false): boolean {
  if (count < 2 || count > MAX_BOT_TILES) {
    return false
  }
  loadTiling()
  const preset = selected ? undefined : memory.presets.get(count)
  const activeId = useAppStore.getState().activeWorktreeId
  const bots = new Map<string, Bot>()
  const active = candidates.find((bot) => botWorkspaceId(bot) === activeId)
  if (preset) {
    for (const bot of candidates) {
      const id = botWorkspaceId(bot)
      if (preset.refs.get(id) === botRefKey(bot) && canOpen(bot)) {
        bots.set(id, bot)
      }
    }
  }
  for (const bot of candidates) {
    if (bots.size === count) {
      break
    }
    if (!bots.has(botWorkspaceId(bot)) && canOpen(bot)) {
      bots.set(botWorkspaceId(bot), bot)
    }
  }
  if (bots.size !== count) {
    return false
  }
  if (!preset && active && !bots.has(botWorkspaceId(active)) && canOpen(active)) {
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
  const refs = new Map(Array.from(bots, ([id, bot]) => [id, botRefKey(bot)] as const))
  setTiling({ refs, layout: layoutForBots(preset, bots), expanded: false })
  return true
}

export function splitBotTile(
  source: Bot,
  groupId: string,
  next: Bot,
  tiling: VisibleBotTiling | null
): void {
  const id = botWorkspaceId(source)
  const nextId = botWorkspaceId(next)
  const state = useAppStore.getState()
  const landing = botLandingSplit(state.layoutByWorktree[id], groupId)
  const previous = tiling ? memory.active : null
  const refs = new Map(previous?.refs ?? [[id, botRefKey(source)]])
  if (
    previous?.layout !== tiling?.sourceLayout ||
    !landing ||
    state.splitLandingGroupIds[groupId] !== id ||
    refs.size >= MAX_BOT_TILES ||
    refs.has(nextId) ||
    !canOpen(source) ||
    !canOpen(next) ||
    !appStoreActions.closeEmptyGroup(id, groupId)
  ) {
    return
  }
  appStoreActions.ensureWorktreeRootGroup(nextId)
  refs.set(nextId, botRefKey(next))
  const split = buildSplitNode(id, nextId, landing.direction, 'second')
  const branch = { ...split, ratio: landing.ratio }
  setTiling({
    refs,
    layout: previous ? replaceLeaf(previous.layout, id, branch) : branch,
    expanded: false
  })
  focusBotTile(next)
}

export function endBotTiling(): void {
  setTiling(null)
}

export function toggleBotTile(tiling: VisibleBotTiling, bot: Bot): void {
  const current = memory.active
  if (current?.layout === tiling.sourceLayout && focusBotTile(bot)) {
    setTiling({ ...current, expanded: !tiling.expanded })
  }
}

export function swapBotTiles(tiling: VisibleBotTiling, from: string, to: string): void {
  const current = memory.active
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
  const previous = memory.active
  const to = botWorkspaceId(next)
  if (
    previous?.layout !== tiling.sourceLayout ||
    previous.expanded !== tiling.expanded ||
    !tiling.bots.has(from) ||
    previous.refs.has(to) ||
    !canOpen(next) ||
    !openBotHome(next)
  ) {
    return false
  }
  appStoreActions.ensureWorktreeRootGroup(to)
  const refs = new Map(previous.refs)
  refs.delete(from)
  refs.set(to, botRefKey(next))
  setTiling({
    refs,
    layout: replaceLeaf(previous.layout, from, { type: 'leaf', groupId: to }),
    expanded: previous.expanded
  })
  return true
}

export function resizeBotTiles(tiling: VisibleBotTiling, path: string[], ratio: number): void {
  const current = memory.active
  if (current?.layout === tiling.sourceLayout && !current.expanded) {
    const sourcePath =
      tiling.layout === current.layout ? path : botTileSourcePath(current.layout, tiling.bots, path)
    setTiling({
      ...current,
      layout: updateSplitRatio(current.layout, sourcePath, ratio)
    })
  }
}

export function equalizeBotTiles(tiling: VisibleBotTiling): void {
  const current = memory.active
  if (current?.layout === tiling.sourceLayout) {
    setTiling({ ...current, layout: equalizeBotLayout(current.layout), expanded: false })
  }
}

export function removeBotTile(tiling: VisibleBotTiling, id: string): void {
  const current = memory.active
  const successor = findClosedGroupSuccessorId(tiling.layout, id)
  const next = successor && tiling.bots.get(successor)
  if (current?.layout !== tiling.sourceLayout || !next || !focusBotTile(next)) {
    return
  }
  const refs = new Map(current.refs)
  refs.delete(id)
  const layout = removeGroupLayoutLeaf(current.layout, id)
  setTiling(layout && refs.size > 1 ? { layout, refs, expanded: false } : null)
}
