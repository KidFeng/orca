import { toast } from 'sonner'
import { isRecord } from '#shared/validation/record'
import type { TabGroupLayoutNode } from '#shared/workspace-layout/tab-groups/tab-types'
import { translate } from '@/i18n/i18n'
import { currentWindowKey } from '@/lib/workspace/ownership/window-ownership-identity'
import { MAX_BOT_TILES } from './bot-tile-layout'

export type BotTilePlan = {
  layout: TabGroupLayoutNode
  refs: ReadonlyMap<string, string>
}

export type BotTileMemory = {
  active: (BotTilePlan & { expanded: boolean }) | null
  presets: ReadonlyMap<number, BotTilePlan>
}

const storageKey = (): string => `orca.botTiling.v1:${currentWindowKey()}`

function parsePlan(value: unknown): BotTilePlan | null {
  if (!isRecord(value) || !isRecord(value.refs)) {
    return null
  }
  const storedRefs = value.refs
  const refs = new Map<string, string>()
  const seen = new Set<string>()
  function parseNode(node: unknown, depth: number): TabGroupLayoutNode | null {
    if (!isRecord(node) || depth >= MAX_BOT_TILES || refs.size >= MAX_BOT_TILES) {
      return null
    }
    if (node.type === 'leaf') {
      const id = node.groupId
      if (typeof id !== 'string' || !id || refs.has(id)) {
        return null
      }
      const ref = storedRefs[id]
      if (typeof ref !== 'string' || !ref || seen.has(ref)) {
        return null
      }
      refs.set(id, ref)
      seen.add(ref)
      return { type: 'leaf', groupId: id }
    }
    const { direction, ratio = 0.5 } = node
    if (
      node.type !== 'split' ||
      (direction !== 'horizontal' && direction !== 'vertical') ||
      typeof ratio !== 'number' ||
      !(ratio > 0 && ratio < 1)
    ) {
      return null
    }
    const first = parseNode(node.first, depth + 1)
    const second = first && parseNode(node.second, depth + 1)
    return first && second ? { type: 'split', direction, ratio, first, second } : null
  }
  const layout = parseNode(value.layout, 0)
  return layout?.type === 'split' ? { layout, refs } : null
}

export function readBotTileMemory(): BotTileMemory {
  const presets = new Map<number, BotTilePlan>()
  try {
    const raw = localStorage.getItem(storageKey())
    if (raw && raw.length <= 128 * 1024) {
      const value: unknown = JSON.parse(raw)
      if (isRecord(value) && Array.isArray(value.presets)) {
        for (const entry of value.presets.slice(0, MAX_BOT_TILES - 1)) {
          const plan = parsePlan(entry)
          if (plan) {
            presets.set(plan.refs.size, plan)
          }
        }
        const plan = typeof value.active === 'number' && presets.get(value.active)
        return { presets, active: plan ? { ...plan, expanded: false } : null }
      }
    }
  } catch {
    // A disabled storage area must not block opening chats.
  }
  return { presets, active: null }
}

export function saveBotTileMemory({ active, presets }: BotTileMemory): void {
  try {
    localStorage.setItem(
      storageKey(),
      JSON.stringify({
        active: active?.refs.size ?? null,
        presets: Array.from(presets.values(), ({ layout, refs }) => ({
          layout,
          refs: Object.fromEntries(refs)
        }))
      })
    )
  } catch {
    toast.error(
      translate('bots.tiling.saveFailed', 'Could not save the bot layout on this device.'),
      {
        id: 'bot-tiling-save-failed'
      }
    )
  }
}
