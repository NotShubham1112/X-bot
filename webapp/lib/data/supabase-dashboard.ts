import 'server-only'

import { requireCurrentUser } from '@/lib/supabase/auth'
import { supabaseAdminRequest } from '@/lib/supabase/admin'

type ProfileRow = { timezone: string | null }
type PostRow = { id: string; slot_number: number; title: string; category: string; status: string; quality_score: number | null; content_date: string; body: string; metadata: Record<string, unknown> | null }
type RunRow = { id: string; status: string; trigger: string; started_at: string | null; completed_at: string | null; posts_created: number; total_cost_usd: number; error_message: string | null; created_at: string }
type ResearchRow = { id: string; topic: string; url: string; verification: string; discovered_at: string }
type AssetRow = { id: string; title: string; asset_type: string; created_at: string }
type UsageRow = { id: string; provider: string; model: string; input_tokens: number; output_tokens: number; cost_usd: number; created_at: string }
type EventRow = { id: string; event_type: string; message: string; created_at: string }
type DeliveryRow = { id: string; status: string; delivered_at: string | null; error_message: string | null; created_at: string }

function localDate(timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export async function getDashboardSnapshot() {
  const user = await requireCurrentUser()
  const profile = await supabaseAdminRequest<ProfileRow[]>(
    `/rest/v1/profiles?select=timezone&id=eq.${user.id}&limit=1`,
  )
  const timeZone = profile[0]?.timezone || 'Asia/Kolkata'
  const today = localDate(timeZone)
  const [posts, runs, research, assets, usage, events, deliveries] = await Promise.all([
    supabaseAdminRequest<PostRow[]>(`/rest/v1/content_posts?select=id,slot_number,title,category,status,quality_score,content_date,body,metadata&user_id=eq.${user.id}&content_date=eq.${today}&order=slot_number.asc`),
    supabaseAdminRequest<RunRow[]>(`/rest/v1/agent_runs?select=id,status,trigger,started_at,completed_at,posts_created,total_cost_usd,error_message,created_at&user_id=eq.${user.id}&order=created_at.desc&limit=1`),
    supabaseAdminRequest<ResearchRow[]>(`/rest/v1/research_items?select=id,topic,url,verification,discovered_at&user_id=eq.${user.id}&order=discovered_at.desc&limit=100`),
    supabaseAdminRequest<AssetRow[]>(`/rest/v1/design_assets?select=id,title,asset_type,created_at&user_id=eq.${user.id}&order=created_at.desc&limit=100`),
    supabaseAdminRequest<UsageRow[]>(`/rest/v1/model_usage?select=id,provider,model,input_tokens,output_tokens,cost_usd,created_at&user_id=eq.${user.id}&order=created_at.desc&limit=500`),
    supabaseAdminRequest<EventRow[]>(`/rest/v1/workflow_events?select=id,event_type,message,created_at&user_id=eq.${user.id}&order=created_at.desc&limit=8`),
    supabaseAdminRequest<DeliveryRow[]>(`/rest/v1/slack_deliveries?select=id,status,delivered_at,error_message,created_at&user_id=eq.${user.id}&order=created_at.desc&limit=1`),
  ])

  return {
    today,
    timeZone,
    posts,
    latestRun: runs[0] ?? null,
    researchCount: research.length,
    verifiedResearchCount: research.filter((item) => item.verification === 'verified').length,
    svgCount: assets.filter((asset) => asset.asset_type === 'svg').length,
    pngCount: assets.filter((asset) => asset.asset_type === 'png').length,
    usageTodayUsd: usage.filter((item) => localDate(timeZone) === localDate(timeZone) && new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(item.created_at)) === today).reduce((sum, item) => sum + Number(item.cost_usd || 0), 0),
    usageRequests: usage.filter((item) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(item.created_at)) === today).length,
    activity: events,
    latestDelivery: deliveries[0] ?? null,
  }
}
