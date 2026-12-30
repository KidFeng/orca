import { terminalViewMountTabIds } from '../workspace-mounting/terminal-provider-probe-holds'
import { useAnyBrowserGuestNeedsPaint } from '../../browser-pane/host-guest/retention/browser-guest-paint-retention'
import { NativeChatSurfaceHost } from '../../native-chat/pane/routing/NativeChatSurfaceHost'
import { WorktreeSplitSurface } from './TerminalWorktreeSplitSurface'
import { selectParkedEquivalentMountTabIds } from '../workspace-mounting/startup-terminal-tab-hold'
import { hasPendingBackgroundMounts } from '@/store/terminals/mounting/activation-deferred-tab-admission'
import type { TerminalController } from './use-terminal-controller'
import { useVisibleBotTiling } from '@/components/bots/tiling/bot-tiling'
import { BotTileProvider } from '@/components/tab-group/bot-tiling/BotTileContext'
import { BotTileLayout } from '@/components/tab-group/bot-tiling/BotTileLayout'

export function TerminalSplitWorkspaceSurfaces({
  controller
}: {
  controller: TerminalController
}): React.JSX.Element | null {
  const {
    activationDeferredMountTabIdsByWorktreeRef,
    activeGroupIdByWorktree,
    activeView,
    activityTerminalPortals,
    anyMountedWorktreeHasLayout,
    backgroundMountTabIdsByWorktreeRef,
    probeHoldsByWorktreeRef,
    effectiveActiveLayout,
    effectiveParkedTerminalWorktreeIds,
    forceParkedTerminalWorktreeIds,
    getEffectiveLayoutForWorktree,
    prewarmLeasesRef,
    measurableBackgroundWorktreeIdsRef,
    mountedWorktreeIdsRef,
    renderedActiveWorktreeId,
    startupTerminalTabHold,
    workspaceSurfaces
  } = controller
  // Every browser guest has this and TerminalSurface as ancestors; both must allow compositing for remote control to receive frames.
  const retainBrowserGuestPaint = useAnyBrowserGuestNeedsPaint(!effectiveActiveLayout)
  const activeChatWorktreeId =
    activeView === 'terminal' && Boolean(effectiveActiveLayout) ? renderedActiveWorktreeId : null
  const tiling = useVisibleBotTiling(activeChatWorktreeId)
  if (!anyMountedWorktreeHasLayout) {
    return null
  }
  return (
    <div
      className={`relative flex flex-1 min-w-0 min-h-0 overflow-hidden${
        effectiveActiveLayout
          ? ''
          : retainBrowserGuestPaint
            ? ' opacity-0 pointer-events-none'
            : ' hidden'
      }`}
    >
      {tiling ? <BotTileLayout tiling={tiling} /> : null}
      {workspaceSurfaces
        .filter(
          (workspace) =>
            mountedWorktreeIdsRef.current.has(workspace.id) || tiling?.bots.has(workspace.id)
        )
        .map((workspace) => {
          const layout = getEffectiveLayoutForWorktree(workspace.id)
          if (!layout) {
            return null
          }
          const focused = activeView === 'terminal' && workspace.id === renderedActiveWorktreeId
          const tile = tiling?.bots.has(workspace.id)
          const isVisible = focused || !!tile
          const shouldMeasureHiddenWorktree =
            !isVisible && measurableBackgroundWorktreeIdsRef.current.has(workspace.id)
          const shouldColdParkTerminalPanes =
            !isVisible &&
            !shouldMeasureHiddenWorktree &&
            effectiveParkedTerminalWorktreeIds.has(workspace.id)
          return (
            <BotTileProvider
              key={`tab-groups-${workspace.id}`}
              tiling={tile ? tiling : null}
              id={workspace.id}
              focused={focused}
            >
              <WorktreeSplitSurface
                worktreeId={workspace.id}
                worktreePath={workspace.path}
                layout={layout}
                focusedGroupId={
                  tile && !focused ? undefined : activeGroupIdByWorktree[workspace.id]
                }
                isVisible={isVisible}
                shouldMeasureHiddenWorktree={shouldMeasureHiddenWorktree}
                prewarmStage={
                  shouldMeasureHiddenWorktree
                    ? (prewarmLeasesRef.current.get(workspace.id) ?? null)
                    : null
                }
                shouldColdParkTerminalPanes={shouldColdParkTerminalPanes}
                isForceParked={!tile && forceParkedTerminalWorktreeIds.has(workspace.id)}
                activityTerminalPortals={activityTerminalPortals}
                backgroundMountTabIds={terminalViewMountTabIds(
                  probeHoldsByWorktreeRef.current,
                  backgroundMountTabIdsByWorktreeRef.current,
                  workspace.id
                )}
                hasPendingBackgroundMounts={hasPendingBackgroundMounts(
                  backgroundMountTabIdsByWorktreeRef.current.get(workspace.id) ?? null
                )}
                activationDeferredMountTabIds={selectParkedEquivalentMountTabIds(
                  activationDeferredMountTabIdsByWorktreeRef.current.get(workspace.id),
                  startupTerminalTabHold,
                  workspace.id
                )}
              />
            </BotTileProvider>
          )
        })}
      <NativeChatSurfaceHost
        activeWorktreeId={tiling ? null : activeChatWorktreeId}
        isTerminalViewActive={activeView === 'terminal'}
      />
    </div>
  )
}
