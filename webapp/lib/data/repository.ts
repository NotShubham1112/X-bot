import type {
  ActivityEvent,
  Agent,
  BrandMemorySection,
  Category,
  Design,
  DesignType,
  Integration,
  LibraryQuery,
  LibraryResult,
  ModelUsageSummary,
  Post,
  ResearchSource,
  WorkflowRun,
} from '@/lib/types'
import { filterPosts, sortPosts } from '@/lib/library'
import { activityEvents } from '@/lib/data/activity'
import { agents } from '@/lib/data/agents'
import { designs } from '@/lib/data/designs'
import { brandMemory } from '@/lib/data/memory'
import { integrations } from '@/lib/data/integrations'
import { posts } from '@/lib/data/posts'
import { researchSources } from '@/lib/data/research'
import { runs } from '@/lib/data/runs'
import { modelUsage } from '@/lib/data/usage'

/**
 * The studio's data access contract. Every screen reads through this interface,
 * so replacing the sample implementation with Supabase queries is a single-file
 * change — no UI component imports mock arrays directly.
 */
export interface StudioRepository {
  listPosts(query?: LibraryQuery): Promise<LibraryResult>
  getPost(id: string): Promise<Post | null>
  updatePostCopy(
    id: string,
    patch: { title?: string; body?: string; category?: Category },
  ): Promise<Post | null>
  listDesigns(type?: DesignType | 'all'): Promise<Design[]>
  getDesign(id: string): Promise<Design | null>
  listResearch(): Promise<ResearchSource[]>
  getResearch(id: string): Promise<ResearchSource | null>
  listAgents(): Promise<Agent[]>
  getAgent(id: string): Promise<Agent | null>
  listRuns(): Promise<WorkflowRun[]>
  getRun(id: string): Promise<WorkflowRun | null>
  getUsage(): Promise<ModelUsageSummary>
  listIntegrations(): Promise<Integration[]>
  getBrandMemory(): Promise<BrandMemorySection[]>
  saveBrandMemory(sections: BrandMemorySection[]): Promise<BrandMemorySection[]>
  listActivity(): Promise<ActivityEvent[]>
}

let memoryStore: BrandMemorySection[] = brandMemory.map((section) => ({ ...section }))

const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length

/**
 * Sample implementation backed by in-memory data. Writes are session-only and
 * reset on reload — Supabase persistence replaces this class.
 */
export const mockRepository: StudioRepository = {
  async listPosts(query = {}) {
    const page = Math.max(1, query.page ?? 1)
    const pageSize = query.pageSize ?? 6
    const sorted = sortPosts(filterPosts(posts, query), query.sort)
    const start = (page - 1) * pageSize
    return {
      items: sorted.slice(start, start + pageSize),
      total: sorted.length,
      page,
      pageSize,
    }
  },

  async getPost(id) {
    return posts.find((post) => post.id === id) ?? null
  },

  async updatePostCopy(id, patch) {
    const existing = posts.find((post) => post.id === id)
    if (!existing) return null
    const body = patch.body ?? existing.body
    const updated: Post = {
      ...existing,
      title: patch.title ?? existing.title,
      body,
      category: patch.category ?? existing.category,
      wordCount: countWords(body),
      charCount: body.length,
      excerpt: body.split('\n')[0]?.slice(0, 140) ?? existing.excerpt,
    }
    return updated
  },

  async listDesigns(type = 'all') {
    return type === 'all' ? designs : designs.filter((design) => design.type === type)
  },

  async getDesign(id) {
    return designs.find((design) => design.id === id || design.slug === id) ?? null
  },

  async listResearch() {
    return researchSources
  },

  async getResearch(id) {
    return researchSources.find((source) => source.id === id) ?? null
  },

  async listAgents() {
    return agents
  },

  async getAgent(id) {
    return agents.find((agent) => agent.id === id) ?? null
  },

  async listRuns() {
    return runs
  },

  async getRun(id) {
    return runs.find((run) => run.id === id) ?? null
  },

  async getUsage() {
    return modelUsage
  },

  async listIntegrations() {
    return integrations
  },

  async getBrandMemory() {
    return memoryStore
  },

  async saveBrandMemory(sections) {
    memoryStore = sections.map((section) => ({ ...section }))
    return memoryStore
  },

  async listActivity() {
    return activityEvents
  },
}

export const repository: StudioRepository = mockRepository
