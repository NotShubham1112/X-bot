import { designs } from '@/lib/data/designs'
import { posts } from '@/lib/data/posts'
import { DESIGN_TYPES, type DesignType } from '@/lib/types'

export { posts }

export const designTypeDistribution: { type: DesignType; label: string; count: number }[] =
  DESIGN_TYPES.map((type) => ({
    type: type.value,
    label: type.plural,
    count: designs.filter((design) => design.type === type.value).length,
  }))
