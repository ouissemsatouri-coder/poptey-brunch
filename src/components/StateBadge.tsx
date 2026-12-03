import { STATE_LABELS, type CampaignState } from "@/lib/campaigns";

const CLS: Record<CampaignState, string> = {
  draft: "badge-muted",
  scheduled: "badge-warn",
  live: "badge-ok",
  paused: "badge-bad",
  ended: "badge-muted",
};

export function StateBadge({ state }: { state: CampaignState }) {
  return <span className={`badge ${CLS[state]}`} data-testid="state-badge">{STATE_LABELS[state]}</span>;
}
