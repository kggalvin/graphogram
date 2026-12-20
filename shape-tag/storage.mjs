const readableMs = 90_000
const signalLifetimeMs = 120_000
const roomLifetimeMs = 6 * 60 * 60 * 1000
const pageSize = 100

function decodeRoom(row) {
  return row ? {room: JSON.parse(row.body), version: row.version} : null
}

function decodeMessage(row) {
  return {id: row.id, from: row.sender, data: JSON.parse(row.body)}
}

// Snapshot JSON at the boundary so a rejected edit cannot leak into the room.
export function memoryStore() {
  const rooms = new Map()
  const messages = new Map()
  let serial = 0
  return {
    async get(code) {
      return decodeRoom(rooms.get(code))
    },

    async put(code, room, version) {
      if ((rooms.get(code)?.version ?? null) !== version) return false
      rooms.set(code, {body: JSON.stringify(room), version: (version ?? 0) + 1, touched: Date.now()})
      return true
    },

    async mail(code, from, to, payload) {
      const id = ++serial
      messages.set(id, {id, code, sender: from, to, body: JSON.stringify(payload), sent: Date.now()})
    },

    async read(code, to, after = 0) {
      const cutoff = Date.now() - readableMs
      const result = []
      for (const row of messages.values()) {
        if (row.id <= after || row.code !== code || row.to !== to || row.sent < cutoff) continue
        result.push(decodeMessage(row))
        if (result.length === pageSize) break
      }
      return result
    },

    async trim() {
      const now = Date.now()
      for (const [id, row] of messages) if (row.sent < now - signalLifetimeMs) messages.delete(id)
      for (const [code, row] of rooms) if (row.touched < now - roomLifetimeMs) rooms.delete(code)
    }
  }
}
