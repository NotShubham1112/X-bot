import 'server-only'

import { requireCurrentUser } from '@/lib/supabase/auth'
import { supabaseAdminRequest } from '@/lib/supabase/admin'

type RunRow = {
  id: string
  trigger: string
  status: string
  started_at: string | null
  completed_at: string | null
  posts_created: number
  total_cost_usd: number | string | null
  error_message: string | null
  created_at: string
}

type TaskRow = {
  id: string
  run_id: string
  agent_key: string
  task_key: string
  sequence_number: number
  status: string
  error_message: string | null
  attempts: number
  claimed_by: string | null
  lease_expires_at: string | null
  started_at: string | null
  completed_at: string | null
  created_at: string
}

type EventRow = {
  id: string
  run_id: string | null
  event_type: string
  message: string
  created_at: string
}

type ProfileRow = { timezone: string | null }

export type RunQueueSnapshot = {
  timeZone: string
  runs: Array<RunRow & { tasks: TaskRow[]; events: EventRow[] }>
}

export async function getRunQueueSnapshot(): Promise<RunQueueSnapshot> {
  const user = await requireCurrentUser()
  const [profile, runs] = await Promise.all([
    supabaseAdminRequest<ProfileRow[]>(
      `/rest/v1/profiles?select=timezone&id=eq.${user.id}&limit=1`,
    ),
    supabaseAdminRequest<RunRow[]>(
      `/rest/v1/agent_runs?select=id,trigger,status,started_at,completed_at,posts_created,total_cost_usd,error_message,created_at&user_id=eq.${user.id}&order=created_at.desc&limit=50`,
    ),
  ])

  if (runs.length === 0) {
    return { timeZone: profile[0]?.timezone || 'Asia/Kolkata', runs: [] }
  }

  const runIds = runs.map((run) => run.id)
  const runFilter = `in.(${runIds.join(',')})`
  const [tasks, events] = await Promise.all([
    supabaseAdminRequest<TaskRow[]>(
      `/rest/v1/agent_tasks?select=id,run_id,agent_key,task_key,sequence_number,status,error_message,attempts,claimed_by,lease_expires_at,started_at,completed_at,created_at&user_id=eq.${user.id}&run_id=${runFilter}&order=sequence_number.asc`,
    ),
    supabaseAdminRequest<EventRow[]>(
      `/rest/v1/workflow_events?select=id,run_id,event_type,message,created_at&user_id=eq.${user.id}&run_id=${runFilter}&order=created_at.desc&limit=300`,
    ),
  ])

  return {
    timeZone: profile[0]?.timezone || 'Asia/Kolkata',
    runs: runs.map((run) => ({
      ...run,
      tasks: tasks.filter((task) => task.run_id === run.id),
      events: events.filter((event) => event.run_id === run.id),
    })),
  }
}
