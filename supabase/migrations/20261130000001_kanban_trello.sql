-- ========================================================
-- MÓDULO KANBAN / TRELLO (QUADROS, COLUNAS E CARDS)
-- ========================================================

CREATE TABLE IF NOT EXISTS public.tb_kanban_boards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  color TEXT DEFAULT '#6366f1',
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tb_kanban_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id UUID NOT NULL REFERENCES public.tb_kanban_boards(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  color TEXT DEFAULT '#6366f1',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tb_kanban_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id UUID NOT NULL REFERENCES public.tb_kanban_boards(id) ON DELETE CASCADE,
  list_id UUID NOT NULL REFERENCES public.tb_kanban_lists(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  priority TEXT DEFAULT 'media', -- baixa | media | alta | urgente
  labels JSONB DEFAULT '[]'::jsonb,
  assignee TEXT DEFAULT '',
  due_date DATE,
  checklist JSONB DEFAULT '[]'::jsonb,
  comments JSONB DEFAULT '[]'::jsonb,
  position INTEGER NOT NULL DEFAULT 0,
  created_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kanban_lists_board ON public.tb_kanban_lists(board_id, position);
CREATE INDEX IF NOT EXISTS idx_kanban_cards_list ON public.tb_kanban_cards(list_id, position);
CREATE INDEX IF NOT EXISTS idx_kanban_cards_board ON public.tb_kanban_cards(board_id);

ALTER TABLE public.tb_kanban_boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tb_kanban_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tb_kanban_cards ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'tb_kanban_boards' AND policyname = 'Auth access tb_kanban_boards') THEN
    CREATE POLICY "Auth access tb_kanban_boards" ON public.tb_kanban_boards FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'tb_kanban_lists' AND policyname = 'Auth access tb_kanban_lists') THEN
    CREATE POLICY "Auth access tb_kanban_lists" ON public.tb_kanban_lists FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'tb_kanban_cards' AND policyname = 'Auth access tb_kanban_cards') THEN
    CREATE POLICY "Auth access tb_kanban_cards" ON public.tb_kanban_cards FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Habilita Realtime (ignora caso já esteja na publicação)
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.tb_kanban_boards;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.tb_kanban_lists;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.tb_kanban_cards;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
