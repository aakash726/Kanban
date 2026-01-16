import { useEffect, useMemo, useState } from 'react'
import './App.css'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000'

function App() {
  const [boards, setBoards] = useState([])
  const [selectedBoardId, setSelectedBoardId] = useState(null)
  const [boardData, setBoardData] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterLabelId, setFilterLabelId] = useState('')
  const [filterMemberId, setFilterMemberId] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [dragState, setDragState] = useState(null)
  const [activeCardId, setActiveCardId] = useState(null)
  const [dueFilter, setDueFilter] = useState('')

  useEffect(() => {
    const fetchBoards = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/boards`)
        const data = await res.json()
        const list = Array.isArray(data) ? data : []
        setBoards(list)
        if (list.length > 0 && !selectedBoardId) {
          setSelectedBoardId(list[0].id)
        }
      } catch (e) {
        console.error('Error fetching boards', e)
      }
    }
    fetchBoards()
  }, [selectedBoardId])

  const loadBoard = async (boardId) => {
    if (!boardId) return
    setIsLoading(true)
    try {
      const res = await fetch(`${API_BASE_URL}/api/boards/${boardId}`)
      const data = await res.json()
      setBoardData(data)
    } catch (e) {
      console.error('Error fetching board', e)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    if (!selectedBoardId) return
    loadBoard(selectedBoardId)
  }, [selectedBoardId])

  const handleCreateList = async () => {
    const title = window.prompt('List title')
    if (!title || !selectedBoardId) return
    try {
      const res = await fetch(`${API_BASE_URL}/api/boards/${selectedBoardId}/lists`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      })
      const list = await res.json()
      setBoardData((prev) => ({
        ...prev,
        lists: [...prev.lists, { ...list, cards: [] }],
      }))
    } catch (e) {
      console.error('Error creating list', e)
    }
  }

  const handleCreateCard = async (listId) => {
    const title = window.prompt('Card title')
    if (!title) return
    try {
      const res = await fetch(`${API_BASE_URL}/api/lists/${listId}/cards`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      })
      const card = await res.json()
      await loadBoard(selectedBoardId)
    } catch (e) {
      console.error('Error creating card', e)
    }
  }

  const onDragStartList = (e, listId) => {
    setDragState({ type: 'list', listId })
    e.dataTransfer.effectAllowed = 'move'
  }

  const onDragStartCard = (e, cardId, fromListId) => {
    setDragState({ type: 'card', cardId, fromListId })
    e.dataTransfer.effectAllowed = 'move'
  }

  const onDropList = async (e, toIndex) => {
    e.preventDefault()
    if (!dragState || dragState.type !== 'list' || !boardData) return

    const listsCopy = [...boardData.lists]
    const fromIndex = listsCopy.findIndex((l) => l.id === dragState.listId)
    if (fromIndex === -1) return
    const [moved] = listsCopy.splice(fromIndex, 1)
    const insertIndex = toIndex ?? listsCopy.length
    listsCopy.splice(insertIndex, 0, moved)

    const listOrder = listsCopy.map((l, idx) => ({ id: l.id, position: idx + 1 }))
    setBoardData((prev) => ({ ...prev, lists: listsCopy }))
    setDragState(null)

    try {
      await fetch(`${API_BASE_URL}/api/lists/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listOrder }),
      })
    } catch (e) {
      console.error('Error reordering lists', e)
    }
  }

  const onDropCard = async (e, toListId, toIndex) => {
    e.preventDefault()
    if (!dragState || dragState.type !== 'card' || !boardData) return

    const { cardId, fromListId } = dragState
    if (fromListId === toListId && toIndex == null) return

    const listsCopy = boardData.lists.map((l) => ({ ...l, cards: [...l.cards] }))
    const fromList = listsCopy.find((l) => l.id === fromListId)
    const toList = listsCopy.find((l) => l.id === toListId)
    if (!fromList || !toList) return

    const cardIndex = fromList.cards.findIndex((c) => c.id === cardId)
    if (cardIndex === -1) return
    const [moved] = fromList.cards.splice(cardIndex, 1)
    const insertIndex = toIndex ?? toList.cards.length
    toList.cards.splice(insertIndex, 0, moved)

    const cardOrderPayload = []
    listsCopy.forEach((l) => {
      l.cards.forEach((c, idx) => {
        cardOrderPayload.push({ id: c.id, list_id: l.id, position: idx + 1 })
      })
    })

    setBoardData((prev) => ({ ...prev, lists: listsCopy }))
    setDragState(null)

    try {
      await fetch(`${API_BASE_URL}/api/cards/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardOrder: cardOrderPayload }),
      })
    } catch (e) {
      console.error('Error reordering cards', e)
    }
  }

  const onDragOver = (e) => {
    e.preventDefault()
  }

  const filteredBoardData = useMemo(() => {
    if (!boardData) return null
    if (!searchQuery && !filterLabelId && !filterMemberId && !dueFilter) return boardData

    const q = searchQuery.toLowerCase()
    const lists = boardData.lists.map((list) => ({
      ...list,
      cards: list.cards.filter((card) => {
        let ok = true
        if (q) ok = ok && card.title.toLowerCase().includes(q)
        if (filterLabelId) ok = ok && card.labels?.some((l) => String(l.id) === String(filterLabelId))
        if (filterMemberId) ok = ok && card.members?.some((m) => String(m.id) === String(filterMemberId))
        if (dueFilter === 'overdue' && card.due_date) {
          ok = ok && new Date(card.due_date) < new Date()
        }
        if (dueFilter === 'upcoming' && card.due_date) {
          const now = new Date()
          const in7 = new Date()
          in7.setDate(now.getDate() + 7)
          const d = new Date(card.due_date)
          ok = ok && d >= now && d <= in7
        }
        return ok
      }),
    }))

    return { ...boardData, lists }
  }, [boardData, searchQuery, filterLabelId, filterMemberId])

  const activeCard = useMemo(() => {
    if (!boardData || !activeCardId) return null
    for (const list of boardData.lists) {
      const card = list.cards.find((c) => c.id === activeCardId)
      if (card) return { ...card, listId: list.id }
    }
    return null
  }, [boardData, activeCardId])
  const currentBoardTitle = Array.isArray(boards)
    ? boards.find((b) => b.id === selectedBoardId)?.title
    : undefined

  return (
    <div className="app-root">
      <header className="app-header">
        <div className="app-header-left">
          <div className="app-logo">Kanban</div>
          <select
            className="board-select"
            value={selectedBoardId || ''}
            onChange={(e) => setSelectedBoardId(Number(e.target.value))}
          >
            {(Array.isArray(boards) ? boards : []).map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </select>
          {currentBoardTitle && <div className="board-title-display">{currentBoardTitle}</div>}
        </div>
        <div className="app-header-right">
          <input
            type="text"
            className="search-input"
            placeholder="Search cards..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <select
            className="filter-select"
            value={filterLabelId}
            onChange={(e) => setFilterLabelId(e.target.value)}
          >
            <option value="">Labels</option>
            {boardData?.labels?.map((label) => (
              <option key={label.id} value={label.id}>
                {label.name}
              </option>
            ))}
          </select>
          <select
            className="filter-select"
            value={filterMemberId}
            onChange={(e) => setFilterMemberId(e.target.value)}
          >
            <option value="">Members</option>
            {boardData?.users?.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </select>
          <select className="filter-select" value={dueFilter} onChange={(e) => setDueFilter(e.target.value)}>
            <option value="">Due date</option>
            <option value="overdue">Overdue</option>
            <option value="upcoming">Next 7 days</option>
          </select>
        </div>
      </header>

      <main className="board-main">
        {isLoading && <div className="loading">Loading board...</div>}
        {!isLoading && filteredBoardData && (
          <div className="board-canvas">
            {filteredBoardData.lists.map((list, idx) => (
              <section
                key={list.id}
                className="list-column"
                draggable
                onDragStart={(e) => onDragStartList(e, list.id)}
                onDragOver={onDragOver}
                onDrop={(e) => onDropList(e, idx)}
              >
                <header className="list-header">
                  <h3 className="list-title">{list.title}</h3>
                </header>
                <div
                  className="card-list"
                  onDragOver={onDragOver}
                  onDrop={(e) => onDropCard(e, list.id, list.cards.length)}
                >
                  {list.cards.map((card, idx) => (
                    <article
                      key={card.id}
                      className="card-item"
                      draggable
                      onDragStart={(e) => onDragStartCard(e, card.id, list.id)}
                      onDragOver={onDragOver}
                      onDrop={(e) => onDropCard(e, list.id, idx)}
                      onClick={() => setActiveCardId(card.id)}
                    >
                      {card.labels?.length > 0 && (
                        <div className="card-labels-row">
                          {card.labels.map((label) => (
                            <span
                              key={label.id}
                              className="card-label-pill"
                              style={{ backgroundColor: label.color }}
                            />
                          ))}
                        </div>
                      )}
                      <div className="card-title">{card.title}</div>
                      <div className="card-meta-row">
                        {card.due_date && (
                          <span className="card-badge">{new Date(card.due_date).toLocaleDateString()}</span>
                        )}
                        {card.members?.length > 0 && (
                          <div className="card-avatars">
                            {card.members.map((m) => (
                              <div key={m.id} className="avatar-circle">
                                {m.name
                                  .split(' ')
                                  .map((n) => n[0])
                                  .join('')}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  ))}
                  <button className="add-card-btn" onClick={() => handleCreateCard(list.id)}>
                    + Add a card
                  </button>
                </div>
              </section>
            ))}

            <button className="add-list-btn" onClick={handleCreateList}>
              + Add another list
            </button>
          </div>
        )}
      </main>
      {activeCard && (
        <CardModal
          card={activeCard}
          boardLabels={boardData?.labels || []}
          boardUsers={boardData?.users || []}
          onClose={() => setActiveCardId(null)}
          reloadBoard={() => loadBoard(selectedBoardId)}
        />
      )}
    </div>
  )
}

function CardModal({ card, boardLabels, boardUsers, onClose, reloadBoard }) {
  const [saving, setSaving] = useState(false)
  const [title, setTitle] = useState(card.title)
  const [description, setDescription] = useState(card.description || '')
  const [dueDate, setDueDate] = useState(card.due_date ? String(card.due_date).slice(0, 10) : '')

  useEffect(() => {
    setTitle(card.title)
    setDescription(card.description || '')
    setDueDate(card.due_date ? String(card.due_date).slice(0, 10) : '')
  }, [card])

  const saveCardFields = async () => {
    setSaving(true)
    try {
      await fetch(`${API_BASE_URL}/api/cards/${card.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, description, due_date: dueDate || null }),
      })
      await reloadBoard()
    } catch (e) {
      console.error('Error saving card', e)
    } finally {
      setSaving(false)
    }
  }

  const toggleLabel = async (labelId, checked) => {
    try {
      const method = checked ? 'POST' : 'DELETE'
      await fetch(`${API_BASE_URL}/api/cards/${card.id}/labels/${labelId}`, { method })
      await reloadBoard()
    } catch (e) {
      console.error('Error toggling label', e)
    }
  }

  const toggleMember = async (userId, checked) => {
    try {
      const method = checked ? 'POST' : 'DELETE'
      await fetch(`${API_BASE_URL}/api/cards/${card.id}/members/${userId}`, { method })
      await reloadBoard()
    } catch (e) {
      console.error('Error toggling member', e)
    }
  }

  const ensureChecklist = async () => {
    if (card.checklists && card.checklists.length > 0) return card.checklists[0]
    try {
      const res = await fetch(`${API_BASE_URL}/api/cards/${card.id}/checklists`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Checklist' }),
      })
      const checklist = await res.json()
      await reloadBoard()
      return checklist
    } catch (e) {
      console.error('Error creating checklist', e)
      return null
    }
  }

  const addChecklistItem = async () => {
    const text = window.prompt('Checklist item')
    if (!text) return
    const checklist = await ensureChecklist()
    if (!checklist) return
    try {
      await fetch(`${API_BASE_URL}/api/checklists/${checklist.id}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: text }),
      })
      await reloadBoard()
    } catch (e) {
      console.error('Error adding checklist item', e)
    }
  }

  const toggleChecklistItem = async (itemId, current) => {
    try {
      await fetch(`${API_BASE_URL}/api/checklist-items/${itemId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_complete: current ? 0 : 1 }),
      })
      await reloadBoard()
    } catch (e) {
      console.error('Error updating checklist item', e)
    }
  }

  const currentChecklist = card.checklists && card.checklists[0]

  return (
    <div className="card-modal-backdrop" onClick={onClose}>
      <div className="card-modal" onClick={(e) => e.stopPropagation()}>
        <header className="card-modal-header">
          <input
            className="card-modal-title-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={saveCardFields}
            disabled={saving}
          />
          <button className="card-modal-close" onClick={onClose}>
            ✕
          </button>
        </header>
        <section className="card-modal-section">
          <label className="field-label">Description</label>
          <textarea
            className="card-modal-textarea"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={saveCardFields}
            rows={4}
          />
        </section>
        <section className="card-modal-section">
          <label className="field-label">Due date</label>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            onBlur={saveCardFields}
          />
        </section>
        <section className="card-modal-section side-by-side">
          <div>
            <label className="field-label">Labels</label>
            <div className="pill-options">
              {boardLabels.map((label) => {
                const checked = card.labels?.some((l) => l.id === label.id)
                return (
                  <label key={label.id} className="pill-option">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => toggleLabel(label.id, e.target.checked)}
                    />
                    <span
                      className="pill-color"
                      style={{ backgroundColor: label.color }}
                    />
                    <span>{label.name}</span>
                  </label>
                )
              })}
            </div>
          </div>
          <div>
            <label className="field-label">Members</label>
            <div className="pill-options">
              {boardUsers.map((user) => {
                const checked = card.members?.some((m) => m.id === user.id)
                return (
                  <label key={user.id} className="pill-option">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => toggleMember(user.id, e.target.checked)}
                    />
                    <span>{user.name}</span>
                  </label>
                )
              })}
            </div>
          </div>
        </section>
        <section className="card-modal-section">
          <div className="checklist-header-row">
            <label className="field-label">Checklist</label>
            <button className="small-button" onClick={addChecklistItem}>
              + Add item
            </button>
          </div>
          {currentChecklist && currentChecklist.items && currentChecklist.items.length > 0 ? (
            <ul className="checklist-items">
              {currentChecklist.items.map((item) => (
                <li key={item.id} className="checklist-item">
                  <input
                    type="checkbox"
                    checked={Boolean(item.is_complete)}
                    onChange={() => toggleChecklistItem(item.id, item.is_complete)}
                  />
                  <span className={item.is_complete ? 'checklist-text done' : 'checklist-text'}>
                    {item.title}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="checklist-empty">No checklist items yet.</div>
          )}
        </section>
      </div>
    </div>
  )
}

export default App
