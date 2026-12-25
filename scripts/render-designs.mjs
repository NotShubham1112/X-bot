import { readdir, mkdir } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const src = path.resolve('public/designs')
const out = path.join(src, 'png')
await mkdir(out, { recursive: true })
const files = (await readdir(src)).filter((f) => f.endsWith('.svg'))
for (const file of files) {
  const input = path.join(src, file)
  const target = path.join(out, file.replace(/\.svg$/, '.png'))
  await sharp(input, { density: 144 }).resize({ width: 1800 }).png({ compressionLevel: 9 }).toFile(target)
  console.log('rendered', file)
}
