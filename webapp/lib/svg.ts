import 'server-only'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

/**
 * Defense-in-depth sanitizer for SVG assets before they are inlined in the DOM.
 * Assets in /public/designs are authored in this repo, but we still strip anything
 * that could execute or fetch remote content so untrusted files can never run.
 */
export function sanitizeSvg(markup: string): string {
  return markup
    .replace(/<\?xml[^>]*>/gi, '')
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*("|')\s*(javascript:|data:text\/html|https?:|\/\/)[^"']*\2/gi, '')
    .replace(/url\(\s*(['"]?)\s*(javascript:|https?:|\/\/)[^)]*\)/gi, '')
    .replace(/<use[^>]*href\s*=\s*("|')(?!#)[^"']*\1[^>]*>/gi, '')
}

const designDir = path.join(process.cwd(), 'public', 'designs')

export async function loadDesignSvg(slug: string): Promise<string> {
  if (!/^[a-z0-9-]+$/.test(slug)) {
    throw new Error(`Invalid design slug: ${slug}`)
  }
  const raw = await readFile(path.join(designDir, `${slug}.svg`), 'utf8')
  return sanitizeSvg(raw)
}

export async function loadDesignSvgs(slugs: string[]): Promise<Record<string, string>> {
  const entries = await Promise.all(
    slugs.map(async (slug) => [slug, await loadDesignSvg(slug)] as const),
  )
  return Object.fromEntries(entries)
}
