import { useEffect, useMemo, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import './App.css'

const starterProfiles = [
  { id: 1798691917935, name: 'Aarav Mehta', initials: 'AM', color: 'peach', role: 'Product designer', location: 'Pune, India', teaches: ['Figma', 'UI design'], learns: ['React', 'JavaScript'], rating: 'New', swaps: 0, availability: 'Weekday evenings', online: false },
  { id: 1798723541631, name: 'Priya Nair', initials: 'PN', color: 'blue', role: 'Frontend developer', location: 'Kochi, India', teaches: ['React', 'CSS'], learns: ['Photography', 'Lightroom'], rating: 'New', swaps: 0, availability: 'Weekends', online: false },
  { id: 1798731254401, name: 'Ishaan Shah', initials: 'IS', color: 'lavender', role: 'Photographer', location: 'Ahmedabad, India', teaches: ['Photography', 'Lightroom'], learns: ['Figma', 'Branding'], rating: 'New', swaps: 0, availability: 'Flexible schedule', online: false },
  { id: 1798731254402, name: 'Ananya Rao', initials: 'AR', color: 'green', role: 'Data analyst', location: 'Hyderabad, India', teaches: ['Python', 'Excel'], learns: ['Guitar', 'Music theory'], rating: 'New', swaps: 0, availability: 'Weekday evenings', online: false },
  { id: 1798731254403, name: 'Kabir Singh', initials: 'KS', color: 'yellow', role: 'Language tutor', location: 'New Delhi, India', teaches: ['Hindi', 'English'], learns: ['Illustration', 'Procreate'], rating: 'New', swaps: 0, availability: 'Weekends', online: false },
  { id: 1798731254404, name: 'Meera Iyer', initials: 'MI', color: 'pink', role: 'Illustrator', location: 'Chennai, India', teaches: ['Illustration', 'Procreate'], learns: ['Python', 'Data viz'], rating: 'New', swaps: 0, availability: 'Flexible schedule', online: false },
]

const categories = ['All skills', 'Design', 'Technology', 'Languages', 'Creative']

function readSavedProfileIds(value = window.localStorage.getItem('skill-swap-saved-profiles')) {
  try {
    const savedIds = JSON.parse(value ?? '[]')
    return Array.isArray(savedIds) ? savedIds : []
  } catch {
    return []
  }
}

function profileSignature(profile) {
  const normalizedSkills = (skills) => [...skills].map((skill) => skill.trim().toLowerCase()).sort().join('|')
  return `${profile.name.trim().toLowerCase()}::${normalizedSkills(profile.teaches)}::${normalizedSkills(profile.learns)}`
}

function getMatchDetails(profile, myProfile) {
  if (!myProfile || profile.id === myProfile.id) return { isMatch: false, canTeachYou: [], youCanTeach: [] }
  const canTeachYou = myProfile.learns.filter((skill) => profile.teaches.includes(skill))
  const youCanTeach = myProfile.teaches.filter((skill) => profile.learns.includes(skill))
  return { isMatch: canTeachYou.length > 0 && youCanTeach.length > 0, canTeachYou, youCanTeach }
}

function matchesCategory(profile, category) {
  if (category === 'All skills') return true
  const words = {
    Design: ['Figma', 'UI design', 'Branding'],
    Technology: ['React', 'JavaScript', 'CSS', 'Python', 'Excel', 'Data viz'],
    Languages: ['Spanish', 'French'],
    Creative: ['Photography', 'Lightroom', 'Guitar', 'Music theory', 'Illustration', 'Procreate'],
  }
  return [...profile.teaches, ...profile.learns].some((skill) => words[category].includes(skill))
}

function ProfileCard({ profile, saved, unreadCount, matchDetails, isOnline, isOwn, canMessage, onToggleSave, onSayHello }) {
  return (
    <article className="profile-card">
      <div className="card-topline">
        <div className={`avatar avatar-${profile.color}`} aria-label={profile.name}>{profile.initials}</div>
        <button className={`save-button ${saved ? 'is-saved' : ''}`} onClick={() => onToggleSave(profile.id)} aria-label={saved ? `Unsave ${profile.name}` : `Save ${profile.name}`}>
          {saved ? '♥' : '♡'}
        </button>
      </div>
      <div className="person-heading">
        <h3>{profile.name}</h3>
        {isOnline && <span className="online-dot" title="Online now" />}
        {matchDetails?.isMatch && <span className="match-pill">✦ Great match</span>}
      </div>
      <p className="person-role">{profile.role} <span>·</span> {profile.location}</p>
      <p className="availability-pill"><span>◷</span> {profile.availability || 'Flexible schedule'}</p>
      <div className="skill-pair">
        <div><span className="skill-label">CAN TEACH</span><div className="skill-list">{profile.teaches.map((skill) => <span className="skill-chip teach-chip" key={skill}>{skill}</span>)}</div></div>
        <div><span className="skill-label">WANTS TO LEARN</span><div className="skill-list">{profile.learns.map((skill) => <span className="skill-chip learn-chip" key={skill}>{skill}</span>)}</div></div>
      </div>
      <div className="card-footer"><span><b>★</b> {profile.rating} <span className="muted">· {profile.swaps} swaps</span></span><button className="connect-button" disabled={!canMessage} onClick={() => onSayHello(profile)}>{isOwn ? 'Your profile' : canMessage ? 'Say hello' : 'Demo profile'} {unreadCount > 0 && <span className="unread-badge">{unreadCount}</span>} {canMessage && <span className="connect-arrow">↗</span>}</button></div>
    </article>
  )
}

function InboxModal({ conversations, unreadByConversation, onClose, onOpenChat }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="inbox-modal" role="dialog" aria-modal="true" aria-labelledby="inbox-title" onClick={(event) => event.stopPropagation()}>
        <header className="inbox-header"><div><div className="eyebrow">YOUR CONVERSATIONS</div><h2 id="inbox-title">Inbox</h2></div><button className="modal-close" onClick={onClose} aria-label="Close inbox">×</button></header>
        <div className="inbox-list">
          {conversations.length === 0 && <p className="inbox-empty">No conversations yet. Say hello to someone to get started.</p>}
          {conversations.map(({ profile, lastMessage, lastRequest }) => (
            <button className="inbox-row" key={profile.id} onClick={() => onOpenChat(profile)}>
              <div className={`avatar avatar-${profile.color}`}>{profile.initials}</div>
              <div className="inbox-person"><b>{profile.name}</b><span>{lastMessage ? `${lastMessage.senderName}: ${lastMessage.text}` : lastRequest ? `Swap request ${lastRequest.status}` : 'Conversation'}</span></div>
            <div className="inbox-row-meta"><time>{lastMessage ? new Date(lastMessage.createdAt).toLocaleDateString() : ''}</time>{unreadByConversation[profile.id] > 0 && <span className="inbox-unread">{unreadByConversation[profile.id]}</span>}</div>
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}

function SwapRequestCard({ request, myProfileId, onRespond }) {
  const canRespond = request.status === 'pending' && String(request.toProfileId) === String(myProfileId)
  return (
    <article className="swap-request-card">
      <div className="swap-request-heading"><b>Skill swap request</b><span className={`request-status status-${request.status}`}>{request.status}</span></div>
      <p><strong>{request.fromName}</strong> offers {request.offerSkills.join(', ')} for {request.wantedSkills.join(', ')}.</p>
      {canRespond && <div className="request-actions"><button onClick={() => onRespond(request.id, 'accepted')}>Accept</button><button onClick={() => onRespond(request.id, 'declined')}>Decline</button></div>}
    </article>
  )
}

function AuthScreen({ onAuthenticated, isDark }) {
  const [mode, setMode] = useState('register')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [profileId, setProfileId] = useState('')
  const [claimableProfiles, setClaimableProfiles] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    fetch('/api/profiles/claimable')
      .then((response) => response.json())
      .then((result) => setClaimableProfiles(result.profiles ?? []))
      .catch(() => setClaimableProfiles([]))
  }, [])

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, profileId: profileId || null }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not sign in. Please try again.')
      onAuthenticated(result.user)
    } catch (submitError) {
      setError(submitError.message || 'Could not reach the server. Is it running?')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className={`auth-screen ${isDark ? 'theme-dark' : ''}`}>
      <section className="auth-card"><a className="wordmark" href="#top"><span className="brand-icon">↗</span> skill<span>swap</span></a>
        <div className="eyebrow">A COMMUNITY BUILT ON CURIOSITY</div>
        <h1>{mode === 'register' ? 'Join the swap.' : 'Welcome back.'}</h1>
        <p>{mode === 'register' ? 'Create an account to save your profile and start swapping skills.' : 'Sign in to pick up where your next skill swap left off.'}</p>
        <form onSubmit={submit}>
          {mode === 'register' && <label>Your name<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" minLength={2} maxLength={80} required /></label>}
          <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" maxLength={254} required /></label>
          <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={8} maxLength={256} required /></label>
          {mode === 'register' && claimableProfiles.length > 0 && <label>Already have a profile? (optional)<select value={profileId} onChange={(event) => setProfileId(event.target.value)}><option value="">Create a new profile later</option>{claimableProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name} · {profile.teaches.join(', ')}</option>)}</select></label>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="hero-cta auth-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Sign in'} <span>↗</span></button>
        </form>
        <button className="auth-switch" onClick={() => { setMode(mode === 'register' ? 'login' : 'register'); setError('') }}>{mode === 'register' ? 'Already have an account? Sign in' : 'New here? Create an account'}</button>
      </section>
    </main>
  )
}

function App() {
  const [authUser, setAuthUser] = useState(undefined)
  const authUserRef = useRef(authUser)
  authUserRef.current = authUser
  const [isDark, setIsDark] = useState(() => window.localStorage.getItem('skill-swap-theme') === 'dark')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All skills')
  const [availabilityFilter, setAvailabilityFilter] = useState('Any schedule')
  const [savedIds, setSavedIds] = useState(readSavedProfileIds)
  const [showSaved, setShowSaved] = useState(false)
  const [showInbox, setShowInbox] = useState(false)
  const [profiles, setProfiles] = useState(starterProfiles)
  const [onlineProfileIds, setOnlineProfileIds] = useState([])
  const [myProfileId, setMyProfileId] = useState(() => Number(window.localStorage.getItem('skill-swap-my-profile-id')) || null)
  const myProfileIdRef = useRef(myProfileId)
  myProfileIdRef.current = myProfileId
  const [liveConnected, setLiveConnected] = useState(false)
  const socketRef = useRef(null)
  const searchInputRef = useRef(null)
  const [activeChat, setActiveChat] = useState(null)
  const [messages, setMessages] = useState({})
  const [swapRequests, setSwapRequests] = useState([])
  const [messageDraft, setMessageDraft] = useState('')
  const [unreadByConversation, setUnreadByConversation] = useState({})
  const activeChatIdRef = useRef(null)
  const [typingByConversation, setTypingByConversation] = useState({})
  const typingTimerRef = useRef(null)
  const [senderId] = useState(() => crypto.randomUUID())
  activeChatIdRef.current = activeChat?.id === undefined ? null : String(activeChat.id)
  const myProfile = profiles.find((profile) => profile.id === myProfileId)
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [teach, setTeach] = useState('')
  const [learn, setLearn] = useState('')
  const [availability, setAvailability] = useState('Flexible schedule')
  const [editingProfile, setEditingProfile] = useState(null)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    fetch('/api/auth/me', { credentials: 'include' })
      .then((response) => response.json())
      .then((result) => setAuthUser(result.user))
      .catch(() => setAuthUser(null))
  }, [])

  useEffect(() => {
    if (authUser === undefined) return
    if (authUser?.profileId) {
      const profileId = Number(authUser.profileId)
      setMyProfileId(profileId)
      window.localStorage.setItem('skill-swap-my-profile-id', String(profileId))
    } else {
      setMyProfileId(null)
      window.localStorage.removeItem('skill-swap-my-profile-id')
    }
  }, [authUser?.id, authUser?.profileId])

  useEffect(() => {
    if (!authUser) {
      setLiveConnected(false)
      return
    }
    const socket = io(import.meta.env.VITE_SOCKET_URL || (import.meta.env.DEV ? 'http://localhost:3001' : undefined), { withCredentials: true })
    socketRef.current = socket
    socket.on('connect', () => {
      setLiveConnected(true)
      if (myProfileIdRef.current) socket.emit('presence:join', myProfileIdRef.current)
    })
    socket.on('disconnect', () => setLiveConnected(false))
    socket.on('presence:initial', (profileIds) => setOnlineProfileIds(profileIds.map(String)))
    socket.on('presence:changed', ({ profileId, isOnline }) => {
      setOnlineProfileIds((current) => isOnline
        ? [...new Set([...current, String(profileId)])]
        : current.filter((id) => id !== String(profileId)))
    })
    socket.on('profiles:initial', (savedProfiles) => {
      setProfiles((current) => {
        const existingIds = new Set(current.map((profile) => profile.id))
        return [...current, ...savedProfiles.filter((profile) => !existingIds.has(profile.id))]
      })
    })
    socket.on('profile:created', (profile) => {
      setProfiles((current) => current.some((item) => item.id === profile.id)
        ? current.map((item) => item.id === profile.id ? profile : item)
        : [profile, ...current])
      if (profile.ownerId === authUserRef.current?.id) {
        const profileId = Number(profile.id)
        setMyProfileId(profileId)
        window.localStorage.setItem('skill-swap-my-profile-id', String(profileId))
        setAuthUser((current) => current ? { ...current, profileId } : current)
      }
    })
    socket.on('profile:duplicate', ({ profileId, existingProfile }) => {
      setProfiles((current) => current.filter((item) => String(item.id) !== String(profileId)))
      setFormError(`That matches ${existingProfile.name}'s existing profile. Use a different skill combination.`)
    })
    socket.on('profile:updated', (profile) => {
      setProfiles((current) => current.map((item) => item.id === profile.id ? profile : item))
    })
    socket.on('messages:initial', (savedMessages) => setMessages(savedMessages))
    socket.on('swap-requests:initial', (savedRequests) => setSwapRequests(savedRequests))
    socket.on('swap-request:created', (request) => {
      setSwapRequests((current) => current.some((item) => item.id === request.id) ? current : [...current, request])
      if (String(request.toProfileId) === String(myProfileIdRef.current) && activeChatIdRef.current !== String(request.conversationId)) {
        setUnreadByConversation((current) => ({ ...current, [request.conversationId]: (current[request.conversationId] ?? 0) + 1 }))
      }
    })
    socket.on('swap-request:updated', (request) => {
      setSwapRequests((current) => current.map((item) => item.id === request.id ? request : item))
    })
    socket.on('message:created', ({ conversationId, message }) => {
      setMessages((current) => {
        const conversation = current[conversationId] ?? []
        if (conversation.some((item) => item.id === message.id)) return current
        return { ...current, [conversationId]: [...conversation, message] }
      })
      if (message.senderId !== authUserRef.current?.id && activeChatIdRef.current !== String(conversationId)) {
        setUnreadByConversation((current) => ({ ...current, [conversationId]: (current[conversationId] ?? 0) + 1 }))
      }
    })
    socket.on('chat:typing', ({ conversationId, senderId: typingSenderId, senderName, isTyping }) => {
      if (typingSenderId === senderId) return
      setTypingByConversation((current) => ({ ...current, [conversationId]: isTyping ? senderName : null }))
    })
    return () => {
      clearTimeout(typingTimerRef.current)
      socket.disconnect()
      socketRef.current = null
    }
  }, [authUser?.id])

  useEffect(() => {
    window.localStorage.setItem('skill-swap-saved-profiles', JSON.stringify(savedIds))
  }, [savedIds])

  useEffect(() => {
    function syncSavedProfiles(event) {
      if (event.key === 'skill-swap-saved-profiles') setSavedIds(readSavedProfileIds(event.newValue))
    }
    window.addEventListener('storage', syncSavedProfiles)
    return () => window.removeEventListener('storage', syncSavedProfiles)
  }, [])

  useEffect(() => {
    function handleSearchShortcut(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
      if (event.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setQuery('')
        searchInputRef.current.blur()
      }
    }
    window.addEventListener('keydown', handleSearchShortcut)
    return () => window.removeEventListener('keydown', handleSearchShortcut)
  }, [])

  const visibleProfiles = useMemo(() => profiles.filter((profile) => {
    const searchText = `${profile.name} ${profile.role} ${profile.location} ${profile.teaches.join(' ')} ${profile.learns.join(' ')}`.toLowerCase()
    const isInCategory = category === 'Best matches' ? getMatchDetails(profile, myProfile).isMatch : matchesCategory(profile, category)
    const profileAvailability = profile.availability || 'Flexible schedule'
    const matchesAvailability = availabilityFilter === 'Any schedule' || profileAvailability === availabilityFilter
    return searchText.includes(query.toLowerCase()) && isInCategory && matchesAvailability && (!showSaved || savedIds.includes(profile.id))
  }), [profiles, myProfile, query, category, availabilityFilter, showSaved, savedIds])

  const conversations = useMemo(() => Object.entries(messages)
    .map(([conversationId, conversationMessages]) => ({ conversationId, conversationMessages }))
    .concat(swapRequests.map((request) => ({ conversationId: String(request.conversationId), conversationMessages: messages[String(request.conversationId)] ?? [] })))
    .filter((conversation, index, all) => all.findIndex((item) => item.conversationId === conversation.conversationId) === index)
    .map(({ conversationId, conversationMessages }) => ({
      profile: profiles.find((profile) => String(profile.id) === conversationId),
      lastMessage: conversationMessages.at(-1),
      lastRequest: swapRequests.filter((request) => String(request.conversationId) === conversationId).at(-1),
    }))
    .filter((conversation) => conversation.profile)
    .sort((first, second) => new Date(second.lastMessage?.createdAt ?? second.lastRequest?.createdAt ?? 0) - new Date(first.lastMessage?.createdAt ?? first.lastRequest?.createdAt ?? 0)), [messages, profiles, swapRequests])
  const totalUnread = Object.values(unreadByConversation).reduce((total, count) => total + count, 0)

  function toggleSave(id) {
    setSavedIds((current) => current.includes(id) ? current.filter((savedId) => savedId !== id) : [...current, id])
  }

  function toggleTheme() {
    setIsDark((current) => {
      const nextThemeIsDark = !current
      window.localStorage.setItem('skill-swap-theme', nextThemeIsDark ? 'dark' : 'light')
      return nextThemeIsDark
    })
  }

  function sendMessage(event) {
    event.preventDefault()
    const text = messageDraft.trim()
    if (!text || !activeChat || !socketRef.current?.connected) return
    clearTimeout(typingTimerRef.current)
    socketRef.current.emit('chat:typing', { conversationId: activeChat.id, senderId, senderName: `Guest ${senderId.slice(0, 4)}`, isTyping: false })
    const message = {
      id: crypto.randomUUID(),
      senderId: authUser.id,
      senderName: authUser.name,
      text,
      createdAt: new Date().toISOString(),
    }
    socketRef.current.emit('message:send', { conversationId: activeChat.id, message })
    setMessageDraft('')
  }

  function sendSwapRequest() {
    if (!myProfile || !activeChat || !socketRef.current?.connected) return
    const request = {
      id: crypto.randomUUID(),
      conversationId: String(activeChat.id),
      fromProfileId: myProfile.id,
      toProfileId: activeChat.id,
      fromName: myProfile.name,
      toName: activeChat.name,
      offerSkills: myProfile.teaches,
      wantedSkills: activeChat.teaches,
    }
    socketRef.current.emit('swap-request:send', request)
  }

  function respondToSwapRequest(requestId, status) {
    socketRef.current?.emit('swap-request:reply', { requestId, status })
  }

  function openChat(profile) {
    setShowInbox(false)
    setActiveChat(profile)
    setMessageDraft('')
    setUnreadByConversation((current) => ({ ...current, [profile.id]: 0 }))
  }

  function updateMessageDraft(event) {
    const value = event.target.value
    setMessageDraft(value)
    if (!activeChat || !socketRef.current?.connected) return

    const typingMessage = { conversationId: activeChat.id, senderId, senderName: authUser.name, isTyping: Boolean(value.trim()) }
    socketRef.current.emit('chat:typing', typingMessage)
    clearTimeout(typingTimerRef.current)
    if (value.trim()) {
      typingTimerRef.current = setTimeout(() => {
        socketRef.current?.emit('chat:typing', { ...typingMessage, isTyping: false })
      }, 900)
    }
  }

  function addProfile(event) {
    event.preventDefault()
    const cleanName = name.trim()
    if (!cleanName || !teach.trim() || !learn.trim()) return
    const initials = cleanName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()
    const skillsFromInput = (value) => value.split(',').map((skill) => skill.trim()).filter(Boolean)
    const profile = { ...(editingProfile ?? {}), id: editingProfile?.id ?? Date.now(), name: cleanName, initials, color: editingProfile?.color ?? 'mint', role: editingProfile?.role ?? 'New to the community', location: editingProfile?.location ?? 'Your neighborhood', teaches: skillsFromInput(teach), learns: skillsFromInput(learn), availability, rating: editingProfile?.rating ?? 'New', swaps: editingProfile?.swaps ?? 0, online: editingProfile?.online ?? false }
    const duplicate = profiles.find((item) => String(item.id) !== String(editingProfile?.id) && profileSignature(item) === profileSignature(profile))
    if (duplicate) {
      setFormError(`That matches ${duplicate.name}'s existing profile. Try a different skill combination.`)
      return
    }
    if (editingProfile) {
      setProfiles((current) => current.map((item) => item.id === profile.id ? profile : item))
      socketRef.current?.emit('profile:updated', profile)
    } else {
      setMyProfileId(profile.id)
      window.localStorage.setItem('skill-swap-my-profile-id', String(profile.id))
      setProfiles((current) => [profile, ...current])
      socketRef.current?.emit('profile:created', profile)
      socketRef.current?.emit('presence:join', profile.id)
    }
    setName(''); setTeach(''); setLearn(''); setAvailability('Flexible schedule'); setEditingProfile(null); setFormError(''); setShowForm(false)
  }

  function openProfileForm(profile = null) {
    setFormError('')
    setEditingProfile(profile)
    setName(profile?.name ?? '')
    setTeach(profile?.teaches.join(', ') ?? '')
    setLearn(profile?.learns.join(', ') ?? '')
    setAvailability(profile?.availability ?? 'Flexible schedule')
    setShowForm(true)
  }

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {})
    setMessages({})
    setSwapRequests([])
    setAuthUser(null)
  }

  if (authUser === undefined) return <main className="auth-loading">Loading Skill Swap…</main>
  if (!authUser) return <AuthScreen onAuthenticated={setAuthUser} isDark={isDark} />

  return (
    <div className={`app-shell ${isDark ? 'theme-dark' : ''}`}>
      <header className="site-header"><a className="wordmark" href="#top"><span className="brand-icon">↗</span> skill<span>swap</span></a><nav><a className="nav-active" href="#discover">Discover</a><button className="nav-link" onClick={() => setShowSaved((value) => !value)}>{showSaved ? 'All people' : `Saved${savedIds.length ? ` (${savedIds.length})` : ''}`}</button><button className="nav-link inbox-nav" onClick={() => setShowInbox(true)}>Inbox{totalUnread > 0 && <span className="header-unread">{totalUnread}</span>}</button></nav><div className="header-actions"><span className="account-name">{authUser.name}</span><button className="theme-toggle" onClick={toggleTheme} aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'} title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>{isDark ? '☀' : '☾'}</button><button className="header-cta" onClick={() => openProfileForm(myProfile)}>{myProfile ? 'Edit my profile' : 'Join the community'} <span>↗</span></button><button className="signout-button" onClick={signOut}>Sign out</button></div></header>
      <main id="top">
        <section className="hero"><div className="hero-copy"><div className="eyebrow"><span className="spark">✳</span> A little give, a lot to gain</div><h1>Trade what you know<br />for <em>what you don’t.</em></h1><p>Meet good people. Share your skills. Learn something<br className="desktop-break" /> you’ve always wanted to know.</p><button className="hero-cta" onClick={() => openProfileForm(myProfile)}>{myProfile ? 'Edit your profile' : 'Find your first swap'} <span>↗</span></button><div className="community-proof"><div className="mini-avatars"><span>AM</span><span>PN</span><span>IS</span><span>+</span></div><span><b>6 demo profiles</b> sharing skills across India</span></div></div><div className="hero-art" aria-label="Illustration of a skill exchange"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="art-note note-left"><span>↗</span> I can teach <b>Figma</b></div><div className="art-note note-right"><span>↙</span> I want to learn <b>React</b></div><div className="art-center"><span>you</span><b>↔</b><span>me</span></div><div className="art-star star-one">✳</div><div className="art-star star-two">✦</div><div className="art-star star-three">✳</div></div></section>
        <section className="discover-section" id="discover"><div className="section-heading"><div><div className="eyebrow section-eyebrow">GOOD PEOPLE, GREAT SKILLS</div><h2>Find your kind of curious.</h2></div><div className="heading-meta"><span className={`live-status ${liveConnected ? 'connected' : ''}`}><span />{liveConnected ? 'Live updates on' : 'Connecting live updates'}</span><span className="results-count">{visibleProfiles.length} people nearby <span>↘</span></span></div></div>
          <div className="toolbar"><div className="category-tabs">{myProfile && <button className={`category-tab match-tab ${category === 'Best matches' ? 'active' : ''}`} onClick={() => setCategory('Best matches')}>✦ Best matches</button>}{categories.map((item) => <button key={item} className={`category-tab ${category === item ? 'active' : ''}`} onClick={() => setCategory(item)}>{item}</button>)}<select className="availability-filter" value={availabilityFilter} onChange={(event) => setAvailabilityFilter(event.target.value)} aria-label="Filter by availability"><option>Any schedule</option><option>Flexible schedule</option><option>Weekday mornings</option><option>Weekday evenings</option><option>Weekends</option></select></div><label className="search-box"><span>⌕</span><input ref={searchInputRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Try “photography” or “Python”" aria-label="Search skills and people"/><kbd>Ctrl K</kbd></label></div>
          {visibleProfiles.length ? <div className="profile-grid">{visibleProfiles.map((profile) => <ProfileCard key={profile.id} profile={profile} saved={savedIds.includes(profile.id)} unreadCount={unreadByConversation[profile.id] ?? 0} matchDetails={getMatchDetails(profile, myProfile)} isOnline={profile.online || onlineProfileIds.includes(String(profile.id))} isOwn={String(profile.id) === String(myProfileId)} canMessage={Boolean(profile.ownerId) && String(profile.id) !== String(myProfileId)} onToggleSave={toggleSave} onSayHello={openChat} />)}</div> : <div className="empty-state"><span>⌕</span><h3>{category === 'Best matches' ? 'No mutual matches yet' : 'No swaps found just yet'}</h3><p>{category === 'Best matches' ? 'Try adding more skills to your profile.' : 'Try another skill or switch to a different category.'}</p><button onClick={() => { setQuery(''); setCategory('All skills'); setShowSaved(false) }}>Show everyone</button></div>}
        </section>
        <section className="bottom-banner"><div className="banner-symbol">✳</div><div><h2>You already know something<br />someone wants to learn.</h2><p>Your next favorite skill is one conversation away.</p></div><button onClick={() => openProfileForm(myProfile)}>{myProfile ? 'Edit my profile' : 'Make your first swap'} <span>↗</span></button></section>
      </main>
      <footer><a className="wordmark footer-logo" href="#top"><span className="brand-icon">↗</span> skill<span>swap</span></a><span className="footer-credit">Made by Rohan <span role="img" aria-label="love">❤️</span></span><span className="footer-copyright">© 2027 Skill Swap</span></footer>
      {showInbox && <InboxModal conversations={conversations} unreadByConversation={unreadByConversation} onClose={() => setShowInbox(false)} onOpenChat={openChat} />}
      {showForm && <div className="modal-backdrop" onClick={() => { setShowForm(false); setEditingProfile(null) }}><section className="signup-modal" role="dialog" aria-modal="true" aria-labelledby="form-title" onClick={(event) => event.stopPropagation()}><button className="modal-close" onClick={() => { setShowForm(false); setEditingProfile(null) }} aria-label="Close">×</button><div className="eyebrow">{editingProfile ? 'YOUR SKILLS, YOUR WAY' : 'YOUR FIRST SWAP STARTS HERE'}</div><h2 id="form-title">{editingProfile ? 'Edit your profile' : 'What’s your thing?'}</h2><p>{editingProfile ? 'Update your skills and we’ll refresh your matches.' : 'Add a quick profile and see it appear in the community.'}</p>{formError && <p className="form-error" role="alert">{formError}</p>}<form onSubmit={addProfile}><label>Your name<input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Alex Rivera" required /></label><label>I can teach<input value={teach} onChange={(event) => setTeach(event.target.value)} placeholder="e.g. Guitar, cooking" required /></label><label>I want to learn<input value={learn} onChange={(event) => setLearn(event.target.value)} placeholder="e.g. Web design, React" required /></label><label>Best time to swap<select value={availability} onChange={(event) => setAvailability(event.target.value)}><option>Flexible schedule</option><option>Weekday mornings</option><option>Weekday evenings</option><option>Weekends</option></select></label><button className="hero-cta" type="submit">{editingProfile ? 'Save changes' : 'Create my profile'} <span>↗</span></button></form></section></div>}
      {activeChat && <div className="modal-backdrop" onClick={() => { setActiveChat(null); setMessageDraft('') }}><section className="chat-modal" role="dialog" aria-modal="true" aria-labelledby="chat-title" onClick={(event) => event.stopPropagation()}><header className="chat-header"><div className={`avatar avatar-${activeChat.color}`}>{activeChat.initials}</div><div><h2 id="chat-title">{activeChat.name}</h2><p>{activeChat.role}</p></div><button className="modal-close" onClick={() => { setActiveChat(null); setMessageDraft('') }} aria-label="Close chat">×</button></header><div className="chat-messages">{(messages[activeChat.id] ?? []).length === 0 && <p className="chat-empty">Say hello and start swapping skills.</p>}{(messages[activeChat.id] ?? []).map((message) => <article key={message.id} className={`chat-message ${message.senderId === authUser.id ? 'own' : ''}`}><span>{message.senderId === authUser.id ? 'You' : message.senderName}</span><p>{message.text}</p><time>{new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time></article>)}</div>{swapRequests.filter((request) => String(request.conversationId) === String(activeChat.id)).map((request) => <SwapRequestCard key={request.id} request={request} myProfileId={myProfileId} onRespond={respondToSwapRequest} />)}<div className="chat-typing" aria-live="polite">{typingByConversation[activeChat.id] ? `${typingByConversation[activeChat.id]} is typing…` : ' '}</div>{myProfile && String(myProfile.id) !== String(activeChat.id) && activeChat.ownerId && <><button type="button" className="swap-proposal" onClick={() => setMessageDraft(`I can teach ${myProfile.teaches.join(', ')} and would like to learn ${activeChat.teaches.join(', ')}. Would you like to set up a swap?`)}>Suggest a swap <span>✦</span></button><button type="button" className="swap-request-action" onClick={sendSwapRequest} disabled={swapRequests.some((request) => request.status === 'pending' && String(request.conversationId) === String(activeChat.id) && String(request.fromProfileId) === String(myProfile.id))}>Propose this skill swap</button></>}<form className="chat-form" onSubmit={sendMessage}><input autoFocus maxLength={500} value={messageDraft} onChange={updateMessageDraft} placeholder={`Message ${activeChat.name.split(' ')[0]}...`} aria-label="Message"/><button type="submit" disabled={!messageDraft.trim() || !liveConnected}>Send <span>↗</span></button></form></section></div>}
    </div>
  )
}

export default App
