import { PageHead, Panel, PanelCaption } from '../admin/settings/ui'

/**
 * The Agent's home screen. Agents have no Settings access. The request screens (New request,
 * My requests, All requests) are not built yet, so this page only says where you are.
 */
export function AgentHomePage() {
  return (
    <>
      <PageHead crumb="Agent" title="Agent home" description="Your home screen." />
      <Panel>
        <b>Requests</b>
        <PanelCaption>
          Raising and following requests is not built yet. Settings is not available to Agents.
        </PanelCaption>
      </Panel>
    </>
  )
}
