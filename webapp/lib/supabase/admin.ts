import 'server-only'

import { getSupabaseEnvironment } from '@/lib/env'

type SupabaseRequestOptions = Omit<RequestInit, 'headers'> & {
  headers?: HeadersInit
}

/**
 * Minimal server-only Supabase REST client.
 *
 * This uses the platform fetch API so Phase 1 does not introduce a package-lock
 * change. Never import this module into a Client Component or expose the
 * service-role key to the browser.
 */
export async function supabaseAdminRequest<T>(
  resource: string,
  options: SupabaseRequestOptions = {},
): Promise<T> {
  if (!resource.startsWith('/rest/v1/') && !resource.startsWith('/storage/v1/')) {
    throw new Error('Supabase admin requests are restricted to REST and Storage resources')
  }

  const { url, serviceRoleKey } = getSupabaseEnvironment()
  const headers = new Headers(options.headers)
  headers.set('apikey', serviceRoleKey)
  headers.set('Authorization', `Bearer ${serviceRoleKey}`)
  headers.set('Accept', 'application/json')

  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(`${url}${resource}`, {
    ...options,
    headers,
    cache: 'no-store',
  })

  const responseText = await response.text()
  if (!response.ok) {
    throw new Error(`Supabase request failed (${response.status}): ${responseText.slice(0, 500)}`)
  }

  if (!responseText) return undefined as T

  try {
    return JSON.parse(responseText) as T
  } catch {
    return responseText as T
  }
}

export async function checkSupabaseConnection(): Promise<{ ok: boolean; status: number }> {
  const { url, anonKey } = getSupabaseEnvironment()
  const response = await fetch(`${url}/auth/v1/health`, {
    headers: { apikey: anonKey },
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  })
  return { ok: response.ok, status: response.status }
}

export async function createSignedStorageUrl(
  bucket: string,
  objectPath: string,
  expiresInSeconds = 3600,
): Promise<string> {
  if (!/^[a-z0-9-]+$/.test(bucket)) throw new Error('Invalid storage bucket name')
  if (!objectPath || objectPath.startsWith('/') || objectPath.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new Error('Invalid storage object path')
  }
  if (!Number.isInteger(expiresInSeconds) || expiresInSeconds < 60 || expiresInSeconds > 604800) {
    throw new Error('Signed URL expiry must be between 60 seconds and 7 days')
  }

  const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/')
  const result = await supabaseAdminRequest<{ signedURL?: string }>(
    `/storage/v1/object/sign/${bucket}/${encodedPath}`,
    {
      method: 'POST',
      body: JSON.stringify({ expiresIn: expiresInSeconds }),
    },
  )
  if (!result.signedURL) throw new Error('Supabase Storage did not return a signed URL')

  const { url } = getSupabaseEnvironment()
  if (result.signedURL.startsWith('https://') || result.signedURL.startsWith('http://')) {
    return result.signedURL
  }
  if (result.signedURL.startsWith('/storage/v1/')) return `${url}${result.signedURL}`
  const relativePath = result.signedURL.startsWith('/') ? result.signedURL.slice(1) : result.signedURL
  return `${url}/storage/v1/${relativePath}`
}

export async function uploadSupabaseAsset(
  bucket: string,
  objectPath: string,
  body: BodyInit,
  contentType: string,
): Promise<void> {
  if (!/^[a-z0-9-]+$/.test(bucket)) throw new Error('Invalid storage bucket name')
  const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/')
  await supabaseAdminRequest<unknown>(
    `/storage/v1/object/${bucket}/${encodedPath}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': contentType,
        'x-upsert': 'false',
      },
      body,
    },
  )
}
