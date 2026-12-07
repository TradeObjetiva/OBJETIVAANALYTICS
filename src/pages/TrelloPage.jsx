import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Kanban,
  Plus,
  Search,
  Trash2,
  Calendar,
  CheckSquare,
  MessageSquare,
  User,
  X,
  Edit3,
  Check,
  Database,
  HardDrive,
} from 'lucide-react';
import '../css/trello.css';
import { supabase } from '../services/supabase.js';
import {
  loadBoards,
  createBoard,
  deleteBoard,
  loadBoardData,
  createList,
  updateList,
  deleteList,
  createCard,
  updateCard,
  deleteCard,
  fetchAssignees,
  getCurrentUserName,
} from '../services/trelloService.js';

const PRIORITY_META = {
  baixa: { label: 'Baixa', color: '#10b981', bg: 'rgba(16, 185, 129, 0.14)' },
  media: { label: 'Média', color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.14)' },
  alta: { label: 'Alta', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.16)' },
  urgente: { label: 'Urgente', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.16)' },
};

const AVAILABLE_LABELS = [
  { name: 'Operação', color: '#6366f1', bg: 'rgba(99, 102, 241, 0.18)' },
  { name: 'RH', color: '#06b6d4', bg: 'rgba(6, 182, 212, 0.18)' },
  { name: 'Rotas', color: '#10b981', bg: 'rgba(16, 185, 129, 0.18)' },
  { name: 'Campanha', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.18)' },
  { name: 'PDV', color: '#ec4899', bg: 'rgba(236, 72, 153, 0.18)' },
  { name: 'Urgente', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.18)' },
];

export function TrelloPage() {
  const [storageMode, setStorageMode] = useState('local');
  const [boards, setBoards] = useState([]);
  const [activeBoardId, setActiveBoardId] = useState('');
  const [lists, setLists] = useState([]);
  const [cards, setCards] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('all');

  // Drag & Drop state
  const [draggedCardId, setDraggedCardId] = useState(null);
  const [dragOverListId, setDragOverListId] = useState(null);

  // Quick add states
  const [addingCardListId, setAddingCardListId] = useState(null);
  const [newCardTitle, setNewCardTitle] = useState('');
  const [isAddingList, setIsAddingList] = useState(false);
  const [newListTitle, setNewListTitle] = useState('');

  // Board creation modal
  const [isBoardModalOpen, setIsBoardModalOpen] = useState(false);
  const [newBoardTitle, setNewBoardTitle] = useState('');
  const [newBoardDesc, setNewBoardDesc] = useState('');

  // List rename state
  const [editingListId, setEditingListId] = useState(null);
  const [editingListTitle, setEditingListTitle] = useState('');

  // Card detail modal
  const [selectedCard, setSelectedCard] = useState(null);
  const [newChecklistText, setNewChecklistText] = useState('');
  const [newCommentText, setNewCommentText] = useState('');

  const refreshBoardData = useCallback(async (boardId, mode) => {
    if (!boardId) return;
    const data = await loadBoardData(boardId, mode);
    setLists(data.lists);
    setCards(data.cards);
  }, []);

  const init = useCallback(async () => {
    setLoading(true);
    try {
      const [{ mode, boards: loadedBoards }, people] = await Promise.all([
        loadBoards(),
        fetchAssignees(),
      ]);
      setStorageMode(mode);
      setBoards(loadedBoards);
      setAssignees(people);
      const firstId = loadedBoards[0]?.id || '';
      setActiveBoardId(firstId);
      if (firstId) {
        await refreshBoardData(firstId, mode);
      }
    } finally {
      setLoading(false);
    }
  }, [refreshBoardData]);

  useEffect(() => {
    init();
    const onAuthReady = () => init();
    window.addEventListener('objetiva:auth-ready', onAuthReady);
    return () => window.removeEventListener('objetiva:auth-ready', onAuthReady);
  }, [init]);

  // Realtime sync quando estiver em modo Supabase
  useEffect(() => {
    if (storageMode !== 'supabase' || !activeBoardId) return;
    const channel = supabase
      .channel(`kanban:${activeBoardId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tb_kanban_lists' }, () => {
        refreshBoardData(activeBoardId, 'supabase');
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tb_kanban_cards' }, () => {
        refreshBoardData(activeBoardId, 'supabase');
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [storageMode, activeBoardId, refreshBoardData]);

  const handleBoardChange = async (boardId) => {
    setActiveBoardId(boardId);
    await refreshBoardData(boardId, storageMode);
  };

  const handleCreateBoard = async (e) => {
    e.preventDefault();
    if (!newBoardTitle.trim()) return;
    const board = await createBoard(
      { title: newBoardTitle.trim(), description: newBoardDesc.trim() },
      storageMode
    );
    const updatedBoards = [...boards, board];
    setBoards(updatedBoards);
    setActiveBoardId(board.id);
    setNewBoardTitle('');
    setNewBoardDesc('');
    setIsBoardModalOpen(false);
    await refreshBoardData(board.id, storageMode);
  };

  const handleDeleteCurrentBoard = async () => {
    if (boards.length <= 1) {
      alert('Mantenha pelo menos 1 quadro ativo.');
      return;
    }
    if (!confirm('Deseja realmente excluir este quadro e todos os seus cards?')) return;
    await deleteBoard(activeBoardId, storageMode);
    const remaining = boards.filter((b) => b.id !== activeBoardId);
    setBoards(remaining);
    const nextId = remaining[0]?.id || '';
    setActiveBoardId(nextId);
    if (nextId) await refreshBoardData(nextId, storageMode);
  };

  const handleCreateList = async (e) => {
    e.preventDefault();
    if (!newListTitle.trim() || !activeBoardId) return;
    const created = await createList(
      { boardId: activeBoardId, title: newListTitle.trim(), position: lists.length },
      storageMode
    );
    setLists((prev) => [...prev, created]);
    setNewListTitle('');
    setIsAddingList(false);
  };

  const handleSaveListTitle = async (listId) => {
    if (!editingListTitle.trim()) {
      setEditingListId(null);
      return;
    }
    await updateList(listId, { title: editingListTitle.trim() }, storageMode);
    setLists((prev) => prev.map((l) => (l.id === listId ? { ...l, title: editingListTitle.trim() } : l)));
    setEditingListId(null);
  };

  const handleDeleteList = async (listId) => {
    if (!confirm('Excluir esta coluna e todos os cards nela?')) return;
    await deleteList(listId, storageMode);
    setLists((prev) => prev.filter((l) => l.id !== listId));
    setCards((prev) => prev.filter((c) => c.list_id !== listId));
  };

  const handleCreateCard = async (listId) => {
    if (!newCardTitle.trim() || !activeBoardId) return;
    const listCards = cards.filter((c) => c.list_id === listId);
    const created = await createCard(
      {
        board_id: activeBoardId,
        list_id: listId,
        title: newCardTitle.trim(),
        position: listCards.length,
      },
      storageMode
    );
    setCards((prev) => [...prev, created]);
    setNewCardTitle('');
    setAddingCardListId(null);
  };

  const handleMoveCardToList = async (cardId, targetListId) => {
    const card = cards.find((c) => c.id === cardId);
    if (!card || card.list_id === targetListId) return;
    const targetCount = cards.filter((c) => c.list_id === targetListId).length;

    setCards((prev) =>
      prev.map((c) => (c.id === cardId ? { ...c, list_id: targetListId, position: targetCount } : c))
    );
    if (selectedCard?.id === cardId) {
      setSelectedCard((prev) => ({ ...prev, list_id: targetListId }));
    }
    await updateCard(cardId, { list_id: targetListId, position: targetCount }, storageMode);
  };

  const handleUpdateSelectedCard = async (patch) => {
    if (!selectedCard) return;
    const merged = { ...selectedCard, ...patch };
    setSelectedCard(merged);
    setCards((prev) => prev.map((c) => (c.id === merged.id ? merged : c)));
    await updateCard(merged.id, patch, storageMode);
  };

  const handleDeleteSelectedCard = async () => {
    if (!selectedCard || !confirm('Excluir este card?')) return;
    const id = selectedCard.id;
    setSelectedCard(null);
    setCards((prev) => prev.filter((c) => c.id !== id));
    await deleteCard(id, storageMode);
  };

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cards.filter((c) => {
      if (priorityFilter !== 'all' && c.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        (c.title || '').toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q) ||
        (c.assignee || '').toLowerCase().includes(q) ||
        (c.labels || []).some((l) => l.toLowerCase().includes(q))
      );
    });
  }, [cards, searchQuery, priorityFilter]);

  const toggleCardLabel = (labelName) => {
    if (!selectedCard) return;
    const current = Array.isArray(selectedCard.labels) ? selectedCard.labels : [];
    const next = current.includes(labelName)
      ? current.filter((l) => l !== labelName)
      : [...current, labelName];
    handleUpdateSelectedCard({ labels: next });
  };

  const handleAddChecklistItem = () => {
    if (!newChecklistText.trim() || !selectedCard) return;
    const current = Array.isArray(selectedCard.checklist) ? selectedCard.checklist : [];
    const next = [
      ...current,
      { id: Date.now().toString(36), text: newChecklistText.trim(), done: false },
    ];
    setNewChecklistText('');
    handleUpdateSelectedCard({ checklist: next });
  };

  const handleToggleChecklistItem = (itemId) => {
    if (!selectedCard) return;
    const next = (selectedCard.checklist || []).map((item) =>
      item.id === itemId ? { ...item, done: !item.done } : item
    );
    handleUpdateSelectedCard({ checklist: next });
  };

  const handleRemoveChecklistItem = (itemId) => {
    if (!selectedCard) return;
    const next = (selectedCard.checklist || []).filter((item) => item.id !== itemId);
    handleUpdateSelectedCard({ checklist: next });
  };

  const handleAddComment = () => {
    if (!newCommentText.trim() || !selectedCard) return;
    const current = Array.isArray(selectedCard.comments) ? selectedCard.comments : [];
    const next = [
      {
        id: Date.now().toString(36),
        author: getCurrentUserName(),
        text: newCommentText.trim(),
        created_at: new Date().toISOString(),
      },
      ...current,
    ];
    setNewCommentText('');
    handleUpdateSelectedCard({ comments: next });
  };

  return (
    <div className="trello-wrapper">
      {/* Topbar */}
      <div className="trello-topbar">
        <div className="trello-board-controls">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginRight: '8px' }}>
            <Kanban size={20} color="var(--primary)" />
            <span style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-main)' }}>
              Quadros (Kanban)
            </span>
          </div>

          <select
            className="trello-select"
            value={activeBoardId}
            onChange={(e) => handleBoardChange(e.target.value)}
          >
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </select>

          <button type="button" className="trello-btn primary" onClick={() => setIsBoardModalOpen(true)}>
            <Plus size={14} /> Novo Quadro
          </button>

          {boards.length > 1 && (
            <button type="button" className="trello-btn danger" onClick={handleDeleteCurrentBoard} title="Excluir quadro">
              <Trash2 size={14} />
            </button>
          )}

          <span
            title={
              storageMode === 'supabase'
                ? 'Sincronizado em tempo real no Supabase'
                : 'Rodando em cache local (aplique a migration SQL para sincronizar no Supabase)'
            }
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '11px',
              fontWeight: 700,
              padding: '4px 10px',
              borderRadius: '999px',
              background: storageMode === 'supabase' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.14)',
              color: storageMode === 'supabase' ? '#10b981' : '#f59e0b',
              border: `1px solid ${storageMode === 'supabase' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(245, 158, 11, 0.3)'}`,
            }}
          >
            {storageMode === 'supabase' ? <Database size={12} /> : <HardDrive size={12} />}
            {storageMode === 'supabase' ? 'Supabase Realtime' : 'Modo Local'}
          </span>
        </div>

        <div className="trello-board-controls">
          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              color="var(--text-dim)"
              style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }}
            />
            <input
              type="text"
              className="trello-input"
              placeholder="Buscar card, tag ou responsável..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: '30px', width: '230px' }}
            />
          </div>

          <select
            className="trello-select"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="all">Todas Prioridades</option>
            <option value="urgente">🔴 Urgente</option>
            <option value="alta">🟠 Alta</option>
            <option value="media">🔵 Média</option>
            <option value="baixa">🟢 Baixa</option>
          </select>
        </div>
      </div>

      {/* Board Columns */}
      {loading ? (
        <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-dim)' }}>
          Carregando quadro...
        </div>
      ) : (
        <div className="trello-board-canvas">
          {lists.map((list) => {
            const listCards = filteredCards.filter((c) => c.list_id === list.id);
            const isDragOver = dragOverListId === list.id;

            return (
              <div
                key={list.id}
                className={`trello-column ${isDragOver ? 'drag-over' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverListId(list.id);
                }}
                onDragLeave={() => setDragOverListId(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverListId(null);
                  if (draggedCardId) {
                    handleMoveCardToList(draggedCardId, list.id);
                    setDraggedCardId(null);
                  }
                }}
              >
                <div className="trello-col-header">
                  <div className="trello-col-title-wrap">
                    <span className="trello-col-dot" style={{ background: list.color || 'var(--primary)' }} />
                    {editingListId === list.id ? (
                      <div style={{ display: 'flex', gap: '4px', flex: 1 }}>
                        <input
                          className="trello-input"
                          value={editingListTitle}
                          onChange={(e) => setEditingListTitle(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleSaveListTitle(list.id)}
                          autoFocus
                          style={{ padding: '4px 8px', width: '100%' }}
                        />
                        <button type="button" className="trello-btn primary" onClick={() => handleSaveListTitle(list.id)}>
                          <Check size={12} />
                        </button>
                      </div>
                    ) : (
                      <span
                        className="trello-col-title"
                        onDoubleClick={() => {
                          setEditingListId(list.id);
                          setEditingListTitle(list.title);
                        }}
                        title="Duplo clique para renomear"
                      >
                        {list.title}
                      </span>
                    )}
                    <span className="trello-col-count">{listCards.length}</span>
                  </div>

                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button
                      type="button"
                      className="trello-btn"
                      style={{ padding: '4px 6px' }}
                      onClick={() => {
                        setEditingListId(list.id);
                        setEditingListTitle(list.title);
                      }}
                      title="Renomear coluna"
                    >
                      <Edit3 size={12} />
                    </button>
                    <button
                      type="button"
                      className="trello-btn danger"
                      style={{ padding: '4px 6px' }}
                      onClick={() => handleDeleteList(list.id)}
                      title="Excluir coluna"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                <div className="trello-col-cards">
                  {listCards.map((card) => {
                    const pMeta = PRIORITY_META[card.priority] || PRIORITY_META.media;
                    const checklist = Array.isArray(card.checklist) ? card.checklist : [];
                    const doneCount = checklist.filter((i) => i.done).length;
                    const commentsCount = Array.isArray(card.comments) ? card.comments.length : 0;
                    const isOverdue =
                      card.due_date && card.due_date < new Date().toISOString().slice(0, 10);

                    return (
                      <div
                        key={card.id}
                        className="trello-card"
                        draggable
                        onDragStart={() => setDraggedCardId(card.id)}
                        onDragEnd={() => {
                          setDraggedCardId(null);
                          setDragOverListId(null);
                        }}
                        onClick={() => setSelectedCard(card)}
                      >
                        <div className="trello-card-labels">
                          <span
                            className="trello-label-pill"
                            style={{ color: pMeta.color, background: pMeta.bg }}
                          >
                            {pMeta.label}
                          </span>
                          {(card.labels || []).map((lbl) => {
                            const lMeta = AVAILABLE_LABELS.find((x) => x.name === lbl) || {
                              color: '#94a3b8',
                              bg: 'rgba(148, 163, 184, 0.15)',
                            };
                            return (
                              <span
                                key={lbl}
                                className="trello-label-pill"
                                style={{ color: lMeta.color, background: lMeta.bg }}
                              >
                                {lbl}
                              </span>
                            );
                          })}
                        </div>

                        <div className="trello-card-title">{card.title}</div>

                        <div className="trello-card-footer">
                          <div className="trello-card-meta">
                            {card.due_date && (
                              <span
                                className="trello-meta-badge"
                                style={{
                                  color: isOverdue ? '#ef4444' : 'var(--text-dim)',
                                  background: isOverdue ? 'rgba(239, 68, 68, 0.15)' : undefined,
                                }}
                              >
                                <Calendar size={11} />
                                {card.due_date.split('-').reverse().slice(0, 2).join('/')}
                              </span>
                            )}
                            {checklist.length > 0 && (
                              <span
                                className="trello-meta-badge"
                                style={{
                                  color: doneCount === checklist.length ? '#10b981' : 'var(--text-dim)',
                                }}
                              >
                                <CheckSquare size={11} />
                                {doneCount}/{checklist.length}
                              </span>
                            )}
                            {commentsCount > 0 && (
                              <span className="trello-meta-badge">
                                <MessageSquare size={11} />
                                {commentsCount}
                              </span>
                            )}
                          </div>

                          {card.assignee && (
                            <span className="trello-assignee-chip" title={card.assignee}>
                              <User size={10} />
                              {card.assignee.split(' ')[0]}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Quick Add Card */}
                <div className="trello-add-card-box">
                  {addingCardListId === list.id ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <input
                        type="text"
                        className="trello-input"
                        placeholder="Título do cartão..."
                        value={newCardTitle}
                        onChange={(e) => setNewCardTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCreateCard(list.id);
                          if (e.key === 'Escape') setAddingCardListId(null);
                        }}
                        autoFocus
                      />
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="trello-btn primary"
                          onClick={() => handleCreateCard(list.id)}
                        >
                          Adicionar
                        </button>
                        <button
                          type="button"
                          className="trello-btn"
                          onClick={() => {
                            setAddingCardListId(null);
                            setNewCardTitle('');
                          }}
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="trello-btn"
                      style={{ width: '100%', justifyContent: 'center' }}
                      onClick={() => {
                        setAddingCardListId(list.id);
                        setNewCardTitle('');
                      }}
                    >
                      <Plus size={14} /> Adicionar cartão
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* Add Column */}
          <div className="trello-add-col-card">
            {isAddingList ? (
              <form onSubmit={handleCreateList} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <input
                  type="text"
                  className="trello-input"
                  placeholder="Nome da coluna..."
                  value={newListTitle}
                  onChange={(e) => setNewListTitle(e.target.value)}
                  autoFocus
                />
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button type="submit" className="trello-btn primary">
                    Criar Coluna
                  </button>
                  <button type="button" className="trello-btn" onClick={() => setIsAddingList(false)}>
                    Cancelar
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                className="trello-btn"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={() => setIsAddingList(true)}
              >
                <Plus size={14} /> Adicionar outra coluna
              </button>
            )}
          </div>
        </div>
      )}

      {/* Modal Novo Quadro */}
      {isBoardModalOpen && (
        <div className="trello-modal-backdrop" onClick={() => setIsBoardModalOpen(false)}>
          <div
            className="trello-modal"
            style={{ maxWidth: '460px', padding: '24px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 14px 0', color: 'var(--text-main)' }}>➕ Novo Quadro Kanban</h3>
            <form onSubmit={handleCreateBoard} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <input
                type="text"
                className="trello-input"
                placeholder="Nome do quadro (ex: Demandas RH)"
                value={newBoardTitle}
                onChange={(e) => setNewBoardTitle(e.target.value)}
                required
                autoFocus
              />
              <textarea
                className="trello-input"
                rows={3}
                placeholder="Descrição opcional..."
                value={newBoardDesc}
                onChange={(e) => setNewBoardDesc(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                <button type="button" className="trello-btn" onClick={() => setIsBoardModalOpen(false)}>
                  Cancelar
                </button>
                <button type="submit" className="trello-btn primary">
                  Criar Quadro
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Detalhes do Card */}
      {selectedCard && (
        <div className="trello-modal-backdrop" onClick={() => setSelectedCard(null)}>
          <div className="trello-modal" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                padding: '16px 24px',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
              }}
            >
              <input
                type="text"
                className="trello-input"
                value={selectedCard.title}
                onChange={(e) => handleUpdateSelectedCard({ title: e.target.value })}
                style={{ fontSize: '16px', fontWeight: 800, flex: 1 }}
              />
              <button type="button" className="trello-btn" onClick={() => setSelectedCard(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="trello-modal-body">
              {/* Esquerda: Descrição, Checklist, Comentários */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-dim)', display: 'block', marginBottom: '6px' }}>
                    DESCRIÇÃO
                  </label>
                  <textarea
                    className="trello-input"
                    rows={4}
                    style={{ width: '100%', boxSizing: 'border-box', fontWeight: 500 }}
                    placeholder="Adicione detalhes sobre esta demanda..."
                    value={selectedCard.description || ''}
                    onChange={(e) => handleUpdateSelectedCard({ description: e.target.value })}
                  />
                </div>

                {/* Checklist */}
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-dim)', display: 'block', marginBottom: '8px' }}>
                    CHECKLIST ({(selectedCard.checklist || []).filter((i) => i.done).length}/{(selectedCard.checklist || []).length})
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '8px' }}>
                    {(selectedCard.checklist || []).map((item) => (
                      <div
                        key={item.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '6px 10px',
                          background: 'var(--bg-accent)',
                          borderRadius: '8px',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(item.done)}
                          onChange={() => handleToggleChecklistItem(item.id)}
                          style={{ accentColor: 'var(--primary)' }}
                        />
                        <span
                          style={{
                            flex: 1,
                            fontSize: '12px',
                            textDecoration: item.done ? 'line-through' : 'none',
                            color: item.done ? 'var(--text-dim)' : 'var(--text-main)',
                          }}
                        >
                          {item.text}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveChecklistItem(item.id)}
                          style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type="text"
                      className="trello-input"
                      placeholder="Novo item do checklist..."
                      value={newChecklistText}
                      onChange={(e) => setNewChecklistText(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddChecklistItem()}
                      style={{ flex: 1 }}
                    />
                    <button type="button" className="trello-btn primary" onClick={handleAddChecklistItem}>
                      Adicionar
                    </button>
                  </div>
                </div>

                {/* Comentários */}
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-dim)', display: 'block', marginBottom: '8px' }}>
                    COMENTÁRIOS
                  </label>
                  <div style={{ display: 'flex', gap: '6px', marginBottom: '10px' }}>
                    <input
                      type="text"
                      className="trello-input"
                      placeholder="Escreva um comentário..."
                      value={newCommentText}
                      onChange={(e) => setNewCommentText(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddComment()}
                      style={{ flex: 1 }}
                    />
                    <button type="button" className="trello-btn primary" onClick={handleAddComment}>
                      Enviar
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '180px', overflowY: 'auto' }}>
                    {(selectedCard.comments || []).map((c) => (
                      <div
                        key={c.id}
                        style={{
                          padding: '8px 10px',
                          background: 'var(--bg-accent)',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                          <strong style={{ color: 'var(--primary)' }}>{c.author}</strong>
                          <span style={{ fontSize: '10px', color: 'var(--text-dim)' }}>
                            {new Date(c.created_at).toLocaleString('pt-BR')}
                          </span>
                        </div>
                        <div style={{ color: 'var(--text-main)' }}>{c.text}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Direita: Coluna, Prioridade, Prazo, Responsável, Etiquetas */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-dim)', display: 'block', marginBottom: '4px' }}>
                    COLUNA / STATUS
                  </label>
                  <select
                    className="trello-select"
                    style={{ width: '100%' }}
                    value={selectedCard.list_id}
                    onChange={(e) => handleMoveCardToList(selectedCard.id, e.target.value)}
                  >
                    {lists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-dim)', display: 'block', marginBottom: '4px' }}>
                    PRIORIDADE
                  </label>
                  <select
                    className="trello-select"
                    style={{ width: '100%' }}
                    value={selectedCard.priority || 'media'}
                    onChange={(e) => handleUpdateSelectedCard({ priority: e.target.value })}
                  >
                    <option value="baixa">🟢 Baixa</option>
                    <option value="media">🔵 Média</option>
                    <option value="alta">🟠 Alta</option>
                    <option value="urgente">🔴 Urgente</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-dim)', display: 'block', marginBottom: '4px' }}>
                    RESPONSÁVEL
                  </label>
                  <input
                    type="text"
                    list="trello-assignees-list"
                    className="trello-input"
                    style={{ width: '100%', boxSizing: 'border-box' }}
                    placeholder="Selecione ou digite..."
                    value={selectedCard.assignee || ''}
                    onChange={(e) => handleUpdateSelectedCard({ assignee: e.target.value })}
                  />
                  <datalist id="trello-assignees-list">
                    {assignees.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-dim)', display: 'block', marginBottom: '4px' }}>
                    PRAZO
                  </label>
                  <input
                    type="date"
                    className="trello-input"
                    style={{ width: '100%', boxSizing: 'border-box' }}
                    value={selectedCard.due_date || ''}
                    onChange={(e) => handleUpdateSelectedCard({ due_date: e.target.value || null })}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-dim)', display: 'block', marginBottom: '6px' }}>
                    ETIQUETAS
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {AVAILABLE_LABELS.map((lbl) => {
                      const active = (selectedCard.labels || []).includes(lbl.name);
                      return (
                        <button
                          key={lbl.name}
                          type="button"
                          onClick={() => toggleCardLabel(lbl.name)}
                          style={{
                            border: `1px solid ${active ? lbl.color : 'var(--border)'}`,
                            background: active ? lbl.bg : 'transparent',
                            color: active ? lbl.color : 'var(--text-dim)',
                            borderRadius: '6px',
                            padding: '4px 8px',
                            fontSize: '11px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {active ? '✓ ' : ''}{lbl.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  className="trello-btn danger"
                  style={{ marginTop: 'auto', justifyContent: 'center' }}
                  onClick={handleDeleteSelectedCard}
                >
                  <Trash2 size={14} /> Excluir Cartão
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
