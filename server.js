import express from 'express'
import { createServer } from 'node:http'
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Server } from 'socket.io'

const app = express()
app.use(express.json({ limit: '64kb' }))
const httpServer = createServer(app)
const allowedOrigins = (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173,http://localhost:5174')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
const io = new Server(httpServer, { cors: { origin: allowedOrigins, credentials: true } })
const databasePath = resolve(process.env.DB_PATH ?? 'data/skillswap.sqlite')
await mkdir(dirname(databasePath), { recursive: true })
const database = new DatabaseSync(databasePath)

database.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    profile_id TEXT
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    owner_user_id TEXT
  );
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    data TEXT NOT NULL,
    sender_profile_id TEXT,
    recipient_profile_id TEXT,
    sender_user_id TEXT,
    recipient_user_id TEXT
  );
  CREATE INDEX IF NOT EXISTS messages_by_conversation ON messages(conversation_id, created_at);
  CREATE TABLE IF NOT EXISTS swap_requests (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    data TEXT NOT NULL,
    from_profile_id TEXT,
    to_profile_id TEXT,
    from_user_id TEXT,
    to_user_id TEXT
  );
  CREATE INDEX IF NOT EXISTS requests_by_conversation ON swap_requests(conversation_id, created_at);
`)

function ensureColumn(table, column, definition) {
  try {
    database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
  } catch (error) {
    if (!String(error.message).includes('duplicate column name')) throw error
  }
}

ensureColumn('profiles', 'owner_user_id', 'TEXT')
ensureColumn('messages', 'sender_profile_id', 'TEXT')
ensureColumn('messages', 'recipient_profile_id', 'TEXT')
ensureColumn('messages', 'sender_user_id', 'TEXT')
ensureColumn('messages', 'recipient_user_id', 'TEXT')
ensureColumn('swap_requests', 'from_profile_id', 'TEXT')
ensureColumn('swap_requests', 'to_profile_id', 'TEXT')
ensureColumn('swap_requests', 'from_user_id', 'TEXT')
ensureColumn('swap_requests', 'to_user_id', 'TEXT')

async function readLegacyJson(file, fallback) {
  try {
    return JSON.parse(await readFile(resolve('data', file), 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return fallback
    throw error
  }
}

async function importLegacyFiles() {
  const profiles = await readLegacyJson('profiles.json', [])
  const updateUnownedProfile = database.prepare('UPDATE profiles SET data = ? WHERE id = ? AND owner_user_id IS NULL')
  const insertProfile = database.prepare('INSERT OR IGNORE INTO profiles(id, data) VALUES (?, ?)')
  for (const profile of [...profiles].reverse()) {
    const serialized = JSON.stringify(profile)
    updateUnownedProfile.run(serialized, String(profile.id))
    insertProfile.run(String(profile.id), serialized)
  }

  const conversations = await readLegacyJson('messages.json', {})
  const insertMessage = database.prepare('INSERT OR IGNORE INTO messages(id, conversation_id, created_at, data, recipient_profile_id) VALUES (?, ?, ?, ?, ?)')
  for (const [conversationId, messages] of Object.entries(conversations)) {
    for (const message of messages) {
      insertMessage.run(String(message.id), String(conversationId), message.createdAt, JSON.stringify(message), String(conversationId))
    }
  }
}

await importLegacyFiles()

function getProfiles() {
  return database.prepare('SELECT data, owner_user_id FROM profiles ORDER BY rowid DESC').all().map((row) => ({ ...JSON.parse(row.data), ownerId: row.owner_user_id ?? null }))
}

function getProfileById(profileId) {
  const row = database.prepare('SELECT data, owner_user_id FROM profiles WHERE id = ?').get(String(profileId))
  return row ? { ...JSON.parse(row.data), ownerId: row.owner_user_id ?? null } : null
}

function profileSignature(profile) {
  const normalizedSkills = (skills = []) => [...skills].map((skill) => skill.trim().toLowerCase()).sort().join('|')
  return `${profile.name.trim().toLowerCase()}::${normalizedSkills(profile.teaches)}::${normalizedSkills(profile.learns)}`
}

function saveProfile(profile, ownerUserId) {
  database.prepare('INSERT INTO profiles(id, data, owner_user_id) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, owner_user_id = excluded.owner_user_id')
    .run(String(profile.id), JSON.stringify(profile), ownerUserId ?? null)
}

function saveSwapRequest(request) {
  database.prepare('INSERT INTO swap_requests(id, conversation_id, status, created_at, data, from_profile_id, to_profile_id, from_user_id, to_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(request.id, String(request.conversationId), request.status, request.createdAt, JSON.stringify(request), String(request.fromProfileId), String(request.toProfileId), request.fromUserId, request.toUserId)
}

function updateSwapRequest(request) {
  database.prepare('UPDATE swap_requests SET status = ?, data = ? WHERE id = ?')
    .run(request.status, JSON.stringify(request), request.id)
}

function getSwapRequestsForUser(user) {
  if (!user.profile_id) return []
  return database.prepare('SELECT data FROM swap_requests WHERE from_user_id = ? OR to_user_id = ? ORDER BY rowid ASC')
    .all(user.id, user.id).map((row) => {
      const request = JSON.parse(row.data)
      const isRequester = String(request.fromProfileId) === String(user.profile_id)
      return { ...request, conversationId: isRequester ? String(request.toProfileId) : String(request.fromProfileId) }
    })
}

function getMessagesForUser(user) {
  if (!user.profile_id) return {}
  const rows = database.prepare('SELECT * FROM messages WHERE sender_user_id = ? OR recipient_user_id = ? ORDER BY rowid ASC')
    .all(user.id, user.id)
  const conversations = {}
  for (const row of rows) {
    const message = JSON.parse(row.data)
    let conversationId = row.conversation_id
    if (row.sender_user_id && row.sender_user_id !== user.id) conversationId = row.sender_profile_id
    else if (row.sender_user_id === user.id) conversationId = row.recipient_profile_id
    conversationId = String(conversationId ?? row.conversation_id)
    conversations[conversationId] ??= []
    conversations[conversationId].push(message)
  }
  return conversations
}

const sessionCookie = 'skillswap_session'
const sessionLifetimeMs = 30 * 24 * 60 * 60 * 1000

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function readCookie(cookieHeader, name) {
  const item = (cookieHeader ?? '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))
  return item ? decodeURIComponent(item.slice(name.length + 1)) : null
}

function getUserFromToken(token) {
  if (!token) return null
  const row = database.prepare(`
    SELECT users.id, users.name, users.email, users.profile_id
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `).get(hashToken(token), Date.now())
  return row ?? null
}

function getUserFromRequest(request) {
  return getUserFromToken(readCookie(request.headers.cookie, sessionCookie))
}

function setSessionCookie(response, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  response.setHeader('Set-Cookie', `${sessionCookie}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionLifetimeMs / 1000}${secure}`)
}

function createSession(userId, response) {
  const token = randomBytes(32).toString('base64url')
  database.prepare('INSERT INTO sessions(token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(hashToken(token), userId, Date.now() + sessionLifetimeMs)
  setSessionCookie(response, token)
}

function safeUser(user) {
  return { id: user.id, name: user.name, email: user.email, profileId: user.profile_id ?? null }
}

function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') }
}

app.post('/api/auth/register', (request, response) => {
  const name = String(request.body?.name ?? '').trim()
  const email = String(request.body?.email ?? '').trim().toLowerCase()
  const password = String(request.body?.password ?? '')
  if (name.length < 2 || name.length > 80) return response.status(400).json({ error: 'Name must be between 2 and 80 characters.' })
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) return response.status(400).json({ error: 'Enter a valid email address.' })
  if (password.length < 8 || password.length > 256) return response.status(400).json({ error: 'Password must be at least 8 characters.' })
  if (database.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return response.status(409).json({ error: 'An account with that email already exists.' })

  const claimableProfile = request.body?.profileId
    ? database.prepare('SELECT data FROM profiles WHERE id = ? AND owner_user_id IS NULL').get(String(request.body.profileId))
    : null
  if (request.body?.profileId && !claimableProfile) return response.status(409).json({ error: 'That profile is no longer available to claim.' })

  const id = randomUUID()
  const { salt, hash } = hashPassword(password)
  try {
    const claimedProfile = claimableProfile ? { ...JSON.parse(claimableProfile.data), ownerId: id } : null
    database.prepare('INSERT INTO users(id, name, email, password_salt, password_hash, profile_id) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, name, email, salt, hash, claimedProfile ? String(claimedProfile.id) : null)
    if (claimedProfile) saveProfile(claimedProfile, id)
    const user = { id, name, email, profile_id: claimedProfile ? String(claimedProfile.id) : null }
    createSession(id, response)
    return response.status(201).json({ user: safeUser(user) })
  } catch (error) {
    console.error('Could not create account:', error)
    return response.status(500).json({ error: 'Could not create the account. Please try again.' })
  }
})

app.get('/api/profiles/claimable', (_request, response) => {
  const profiles = database.prepare('SELECT data FROM profiles WHERE owner_user_id IS NULL ORDER BY rowid DESC').all().map((row) => JSON.parse(row.data))
  response.json({ profiles })
})

app.post('/api/auth/login', (request, response) => {
  const email = String(request.body?.email ?? '').trim().toLowerCase()
  const password = String(request.body?.password ?? '')
  const user = database.prepare('SELECT id, name, email, profile_id, password_salt, password_hash FROM users WHERE email = ?').get(email)
  if (!user) return response.status(401).json({ error: 'Email or password is incorrect.' })
  const submitted = Buffer.from(hashPassword(password, user.password_salt).hash, 'hex')
  const expected = Buffer.from(user.password_hash, 'hex')
  if (submitted.length !== expected.length || !timingSafeEqual(submitted, expected)) return response.status(401).json({ error: 'Email or password is incorrect.' })
  createSession(user.id, response)
  return response.json({ user: safeUser(user) })
})

app.get('/api/auth/me', (request, response) => {
  response.json({ user: getUserFromRequest(request) ? safeUser(getUserFromRequest(request)) : null })
})

app.post('/api/auth/logout', (request, response) => {
  const token = readCookie(request.headers.cookie, sessionCookie)
  if (token) database.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token))
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  response.setHeader('Set-Cookie', `${sessionCookie}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`)
  response.json({ ok: true })
})

app.get('/health', (_request, response) => response.json({ ok: true }))

if (process.env.NODE_ENV === 'production') {
  const clientDirectory = resolve('dist')
  app.use(express.static(clientDirectory))
  app.get(/.*/, (_request, response) => response.sendFile(resolve(clientDirectory, 'index.html')))
}

const onlineProfiles = new Map()

function presenceJoin(socket, profileId) {
  const id = String(profileId)
  const sockets = onlineProfiles.get(id) ?? new Set()
  const wasOffline = sockets.size === 0
  sockets.add(socket.id)
  onlineProfiles.set(id, sockets)
  socket.data.profileId = id
  if (wasOffline) io.emit('presence:changed', { profileId: id, isOnline: true })
}

function setProfileOffline(socket) {
  const profileId = socket.data.profileId
  if (!profileId) return
  const sockets = onlineProfiles.get(profileId)
  sockets?.delete(socket.id)
  if (sockets?.size === 0) {
    onlineProfiles.delete(profileId)
    io.emit('presence:changed', { profileId, isOnline: false })
  }
  socket.data.profileId = null
}

io.use((socket, next) => {
  const user = getUserFromToken(readCookie(socket.handshake.headers.cookie, sessionCookie))
  if (!user) return next(new Error('AUTH_REQUIRED'))
  socket.data.userId = user.id
  socket.data.userName = user.name
  socket.data.profileId = user.profile_id ? String(user.profile_id) : null
  socket.join(`user:${user.id}`)
  next()
})

io.on('connection', (socket) => {
  socket.emit('profiles:initial', getProfiles())
  socket.emit('messages:initial', getMessagesForUser({ id: socket.data.userId, profile_id: socket.data.profileId }))
  socket.emit('swap-requests:initial', getSwapRequestsForUser({ id: socket.data.userId, profile_id: socket.data.profileId }))
  socket.emit('presence:initial', [...onlineProfiles.keys()])
  if (socket.data.profileId) presenceJoin(socket, socket.data.profileId)

  socket.on('presence:join', (profileId) => {
    if (!socket.data.profileId || String(profileId) !== socket.data.profileId) return
    presenceJoin(socket, socket.data.profileId)
  })

  socket.on('profile:created', (profile) => {
    if (!profile?.id || !profile.name || socket.data.profileId) return
    const duplicate = getProfiles().find((item) => profileSignature(item) === profileSignature(profile))
    if (duplicate) {
      socket.emit('profile:duplicate', { profileId: profile.id, existingProfile: duplicate })
      return
    }
    const ownedProfile = { ...profile, ownerId: socket.data.userId }
    try {
      saveProfile(ownedProfile, socket.data.userId)
      database.prepare('UPDATE users SET profile_id = ? WHERE id = ?').run(String(profile.id), socket.data.userId)
      socket.data.profileId = String(profile.id)
      presenceJoin(socket, profile.id)
      io.emit('profile:created', ownedProfile)
    } catch (error) {
      console.error('Could not save profile:', error)
    }
  })

  socket.on('profile:updated', (profile) => {
    if (!profile?.id || !profile.name) return
    const owner = database.prepare('SELECT owner_user_id FROM profiles WHERE id = ?').get(String(profile.id))
    if (!owner || owner.owner_user_id !== socket.data.userId) return
    const duplicate = getProfiles().find((item) => String(item.id) !== String(profile.id) && profileSignature(item) === profileSignature(profile))
    if (duplicate) {
      socket.emit('profile:duplicate', { profileId: profile.id, existingProfile: duplicate })
      return
    }
    const updatedProfile = { ...profile, ownerId: socket.data.userId }
    try {
      saveProfile(updatedProfile, socket.data.userId)
      io.emit('profile:updated', updatedProfile)
    } catch (error) {
      console.error('Could not update profile:', error)
    }
  })

  socket.on('message:send', ({ conversationId, message }) => {
    if (!socket.data.profileId || !conversationId || !message?.id || !message.text?.trim()) return
    const recipientProfile = getProfileById(conversationId)
    if (!recipientProfile || String(recipientProfile.id) === socket.data.profileId) return
    const senderProfile = getProfileById(socket.data.profileId)
    const storedMessage = {
      id: String(message.id),
      senderId: socket.data.userId,
      senderName: socket.data.userName,
      senderProfileId: socket.data.profileId,
      text: String(message.text).slice(0, 500),
      createdAt: new Date().toISOString(),
    }
    const recipientUserId = database.prepare('SELECT owner_user_id FROM profiles WHERE id = ?').get(String(recipientProfile.id))?.owner_user_id ?? null
    try {
      database.prepare('INSERT OR IGNORE INTO messages(id, conversation_id, created_at, data, sender_profile_id, recipient_profile_id, sender_user_id, recipient_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(storedMessage.id, String(recipientProfile.id), storedMessage.createdAt, JSON.stringify(storedMessage), socket.data.profileId, String(recipientProfile.id), socket.data.userId, recipientUserId)
      io.to(`user:${socket.data.userId}`).emit('message:created', { conversationId: String(recipientProfile.id), message: storedMessage })
      if (recipientUserId) io.to(`user:${recipientUserId}`).emit('message:created', { conversationId: socket.data.profileId, message: storedMessage })
    } catch (error) {
      console.error('Could not save message:', error)
    }
  })

  socket.on('swap-request:send', (request) => {
    if (!socket.data.profileId || !request?.id || !request.toProfileId) return
    const senderProfile = getProfileById(socket.data.profileId)
    const recipientProfile = getProfileById(request.toProfileId)
    if (!senderProfile || !recipientProfile || senderProfile.id === recipientProfile.id) return
    const recipientUserId = database.prepare('SELECT owner_user_id FROM profiles WHERE id = ?').get(String(recipientProfile.id))?.owner_user_id ?? null
    const storedRequest = {
      id: String(request.id),
      conversationId: String(recipientProfile.id),
      fromProfileId: senderProfile.id,
      toProfileId: recipientProfile.id,
      fromName: senderProfile.name,
      toName: recipientProfile.name,
      fromUserId: socket.data.userId,
      toUserId: recipientUserId,
      offerSkills: senderProfile.teaches,
      wantedSkills: recipientProfile.teaches,
      status: 'pending',
      createdAt: new Date().toISOString(),
    }
    try {
      saveSwapRequest(storedRequest)
      io.to(`user:${socket.data.userId}`).emit('swap-request:created', storedRequest)
      if (recipientUserId) io.to(`user:${recipientUserId}`).emit('swap-request:created', { ...storedRequest, conversationId: String(senderProfile.id) })
    } catch (error) {
      console.error('Could not save swap request:', error)
    }
  })

  socket.on('swap-request:reply', ({ requestId, status }) => {
    if (!['accepted', 'declined'].includes(status)) return
    const storedRequest = getSwapRequestsForUser({ id: socket.data.userId, profile_id: socket.data.profileId }).find((request) => request.id === requestId)
    if (!storedRequest || storedRequest.status !== 'pending' || String(storedRequest.toProfileId) !== socket.data.profileId) return
    const updatedRequest = { ...storedRequest, status, updatedAt: new Date().toISOString() }
    try {
      updateSwapRequest(updatedRequest)
      io.to(`user:${updatedRequest.fromUserId}`).emit('swap-request:updated', { ...updatedRequest, conversationId: String(updatedRequest.toProfileId) })
      io.to(`user:${updatedRequest.toUserId}`).emit('swap-request:updated', { ...updatedRequest, conversationId: String(updatedRequest.fromProfileId) })
    } catch (error) {
      console.error('Could not update swap request:', error)
    }
  })

  socket.on('chat:typing', ({ conversationId, isTyping }) => {
    if (!socket.data.profileId || !conversationId) return
    const recipientProfile = getProfileById(conversationId)
    const recipientUserId = database.prepare('SELECT owner_user_id FROM profiles WHERE id = ?').get(String(recipientProfile?.id))?.owner_user_id
    if (!recipientUserId) return
    io.to(`user:${recipientUserId}`).emit('chat:typing', {
      conversationId: socket.data.profileId,
      senderId: socket.id,
      senderName: socket.data.userName,
      isTyping: Boolean(isTyping),
    })
  })

  socket.on('disconnect', () => setProfileOffline(socket))
})

const port = Number(process.env.PORT ?? 3001)
httpServer.listen(port, '0.0.0.0', () => {
  console.log(`Skill Swap server listening on port ${port}`)
})
