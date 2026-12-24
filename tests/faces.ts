/** Invented pictures of invented people. */
import { crc32, deflateSync } from 'node:zlib'

type Color = [number, number, number]
/** A head and shoulders in two colours. */
export function facePng(back: Color, front: Color, size = 64): Buffer {
  const rows = Buffer.concat(Array.from({ length: size }, (_, y) => Buffer.from([0, ...Array.from({ length: size }, (_, x) => {
    const [u, v] = [x / size - 0.5, y / size]
    return Math.hypot(u, v - 0.38) < 0.18 || Math.hypot(u, (v - 1) * 0.9) < 0.34 ? front : back
  }).flat()])))
  const part = (name: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(name), data])
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)]
    length.writeUInt32BE(data.length)
    sum.writeUInt32BE(crc32(body))
    return Buffer.concat([length, body, sum])
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(size, 0)
  head.writeUInt32BE(size, 4)
  head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), part('IHDR', head), part('IDAT', deflateSync(rows)), part('IEND', Buffer.alloc(0))])
}
export const facePath = (id: number, name = 'avatar.png') => `/uploads/-/system/user/avatar/${id}/${name}`
/** As the API of GitLab gives it. The number at the end changes with everything that the person does. */
export const faceUrl = (id: number, name?: string) => `https://gitlab.com${facePath(id, name)}?v=1798104997`
