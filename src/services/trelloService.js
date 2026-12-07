import { supabase } from './supabase.js';

const LOCAL_STORAGE_KEY = 'objetiva_trello_local_store_v1';

function uuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2) + '-' + Date.now().toString(36);
}

function getDefaultLocalStore() {
  const boardId = uuid();
  const l1 = uuid();
  const l2 = uuid();
  const l3 = uuid();
  const l4 = uuid();

  return {
    boards: [
      {
        id: boardId,
        title: 'Operação & Demandas Gerais',
        description: 'Quadro principal de acompanhamento de tarefas da equipe',
        color: '#6366f1',
        created_at: new Date().toISOString(),
      },
    ],
    lists: [
      { id: l1, board_id: boardId, title: 'A Fazer', position: 0, color: '#64748b' },
      { id: l2, board_id: boardId, title: 'Em Andamento', position: 1, color: '#3b82f6' },
      { id: l3, board_id: boardId, title: 'Aguardando Retorno', position: 2, color: '#f59e0b' },
      { id: l4, board_id: boardId, title: 'Concluído', position: 3, color: '#10b981' },
    ],
    cards: [
      {
        id: uuid(),
        board_id: boardId,
        list_id: l1,
        title: 'Conferir roteiros da semana',
        description: 'Validar cobertura das lojas prioritárias e confirmar escalas.',
        priority: 'alta',
        labels: ['Operação', 'Rotas'],
        assignee: '',
        due_date: new Date().toISOString().slice(0, 10),
        checklist: [
          { id: uuid(), text: 'Importar planilha de roteiros', done: true },
          { id: uuid(), text: 'Confirmar promotores ativos', done: false },
        ],
        comments: [],
        position: 0,
        created_at: new Date().toISOString(),
      },
      {
        id: uuid(),
        board_id: boardId,
        list_id: l2,
        title: 'Validar atestados pendentes no RH',
        description: 'Conferir anexos enviados na grade de assiduidade.',
        priority: 'media',
        labels: ['RH'],
        assignee: '',
        due_date: null,
        checklist: [],
        comments: [],
        position: 0,
        created_at: new Date().toISOString(),
      },
    ],
  };
}

function readLocalStore() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      const seed = getDefaultLocalStore();
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    return JSON.parse(raw);
  } catch {
    return getDefaultLocalStore();
  }
}

function writeLocalStore(store) {
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(store));
}

function isMissingTableError(error) {
  const msg = (error?.message || '').toLowerCase();
  return (
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

export function getCurrentUserName() {
  try {
    const p = JSON.parse(localStorage.getItem('currentUserProfile') || '{}');
    return p?.full_name || p?.email || 'Usuário';
  } catch {
    return 'Usuário';
  }
}

export async function fetchAssignees() {
  try {
    const [{ data: profiles }, { data: staff }] = await Promise.all([
      supabase.from('profiles').select('full_name, email').order('full_name', { ascending: true }),
      supabase.from('tb_colaboradores').select('nome').eq('ativo', true).order('nome', { ascending: true }),
    ]);

    const names = new Set();
    (profiles || []).forEach((p) => {
      if (p.full_name) names.add(p.full_name.trim());
    });
    (staff || []).forEach((s) => {
      if (s.nome) names.add(s.nome.trim());
    });
    return [...names].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  } catch {
    return [];
  }
}

export async function loadBoards() {
  try {
    const { data, error } = await supabase
      .from('tb_kanban_boards')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      if (isMissingTableError(error)) {
        return { mode: 'local', boards: readLocalStore().boards };
      }
      throw error;
    }

    if (!data || data.length === 0) {
      // Cria quadro inicial no Supabase automaticamente
      const created = await createBoard(
        {
          title: 'Operação & Demandas Gerais',
          description: 'Quadro principal de tarefas da equipe',
          color: '#6366f1',
        },
        'supabase'
      );
      return { mode: 'supabase', boards: [created] };
    }

    return { mode: 'supabase', boards: data };
  } catch (err) {
    console.warn('[trelloService] Usando armazenamento local:', err?.message);
    return { mode: 'local', boards: readLocalStore().boards };
  }
}

export async function createBoard({ title, description = '', color = '#6366f1' }, mode = 'supabase') {
  if (mode === 'local') {
    const store = readLocalStore();
    const board = { id: uuid(), title, description, color, created_at: new Date().toISOString() };
    const defaultCols = [
      { title: 'A Fazer', color: '#64748b' },
      { title: 'Em Andamento', color: '#3b82f6' },
      { title: 'Aguardando Retorno', color: '#f59e0b' },
      { title: 'Concluído', color: '#10b981' },
    ];
    store.boards.push(board);
    defaultCols.forEach((c, idx) => {
      store.lists.push({ id: uuid(), board_id: board.id, title: c.title, position: idx, color: c.color });
    });
    writeLocalStore(store);
    return board;
  }

  const { data: board, error } = await supabase
    .from('tb_kanban_boards')
    .insert([{ title, description, color }])
    .select()
    .single();
  if (error) throw error;

  const defaultLists = [
    { board_id: board.id, title: 'A Fazer', position: 0, color: '#64748b' },
    { board_id: board.id, title: 'Em Andamento', position: 1, color: '#3b82f6' },
    { board_id: board.id, title: 'Aguardando Retorno', position: 2, color: '#f59e0b' },
    { board_id: board.id, title: 'Concluído', position: 3, color: '#10b981' },
  ];
  await supabase.from('tb_kanban_lists').insert(defaultLists);
  return board;
}

export async function deleteBoard(boardId, mode = 'supabase') {
  if (mode === 'local') {
    const store = readLocalStore();
    store.boards = store.boards.filter((b) => b.id !== boardId);
    store.lists = store.lists.filter((l) => l.board_id !== boardId);
    store.cards = store.cards.filter((c) => c.board_id !== boardId);
    writeLocalStore(store);
    return;
  }
  const { error } = await supabase.from('tb_kanban_boards').delete().eq('id', boardId);
  if (error) throw error;
}

export async function loadBoardData(boardId, mode = 'supabase') {
  if (mode === 'local') {
    const store = readLocalStore();
    return {
      lists: store.lists.filter((l) => l.board_id === boardId).sort((a, b) => a.position - b.position),
      cards: store.cards.filter((c) => c.board_id === boardId).sort((a, b) => a.position - b.position),
    };
  }

  const [{ data: lists, error: lErr }, { data: cards, error: cErr }] = await Promise.all([
    supabase.from('tb_kanban_lists').select('*').eq('board_id', boardId).order('position', { ascending: true }),
    supabase.from('tb_kanban_cards').select('*').eq('board_id', boardId).order('position', { ascending: true }),
  ]);
  if (lErr) throw lErr;
  if (cErr) throw cErr;

  return { lists: lists || [], cards: cards || [] };
}

export async function createList({ boardId, title, position, color = '#6366f1' }, mode = 'supabase') {
  if (mode === 'local') {
    const store = readLocalStore();
    const list = { id: uuid(), board_id: boardId, title, position, color };
    store.lists.push(list);
    writeLocalStore(store);
    return list;
  }
  const { data, error } = await supabase
    .from('tb_kanban_lists')
    .insert([{ board_id: boardId, title, position, color }])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateList(listId, patch, mode = 'supabase') {
  if (mode === 'local') {
    const store = readLocalStore();
    store.lists = store.lists.map((l) => (l.id === listId ? { ...l, ...patch } : l));
    writeLocalStore(store);
    return;
  }
  const { error } = await supabase.from('tb_kanban_lists').update(patch).eq('id', listId);
  if (error) throw error;
}

export async function deleteList(listId, mode = 'supabase') {
  if (mode === 'local') {
    const store = readLocalStore();
    store.lists = store.lists.filter((l) => l.id !== listId);
    store.cards = store.cards.filter((c) => c.list_id !== listId);
    writeLocalStore(store);
    return;
  }
  const { error } = await supabase.from('tb_kanban_lists').delete().eq('id', listId);
  if (error) throw error;
}

export async function createCard(cardData, mode = 'supabase') {
  const payload = {
    board_id: cardData.board_id,
    list_id: cardData.list_id,
    title: cardData.title,
    description: cardData.description || '',
    priority: cardData.priority || 'media',
    labels: cardData.labels || [],
    assignee: cardData.assignee || '',
    due_date: cardData.due_date || null,
    checklist: cardData.checklist || [],
    comments: cardData.comments || [],
    position: cardData.position ?? 0,
    created_by: getCurrentUserName(),
  };

  if (mode === 'local') {
    const store = readLocalStore();
    const card = { id: uuid(), ...payload, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    store.cards.push(card);
    writeLocalStore(store);
    return card;
  }

  const { data, error } = await supabase.from('tb_kanban_cards').insert([payload]).select().single();
  if (error) throw error;
  return data;
}

export async function updateCard(cardId, patch, mode = 'supabase') {
  const nextPatch = { ...patch, updated_at: new Date().toISOString() };
  if (mode === 'local') {
    const store = readLocalStore();
    let updated = null;
    store.cards = store.cards.map((c) => {
      if (c.id === cardId) {
        updated = { ...c, ...nextPatch };
        return updated;
      }
      return c;
    });
    writeLocalStore(store);
    return updated;
  }

  const { data, error } = await supabase
    .from('tb_kanban_cards')
    .update(nextPatch)
    .eq('id', cardId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteCard(cardId, mode = 'supabase') {
  if (mode === 'local') {
    const store = readLocalStore();
    store.cards = store.cards.filter((c) => c.id !== cardId);
    writeLocalStore(store);
    return;
  }
  const { error } = await supabase.from('tb_kanban_cards').delete().eq('id', cardId);
  if (error) throw error;
}
