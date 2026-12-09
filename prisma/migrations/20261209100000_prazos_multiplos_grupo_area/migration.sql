-- D21/D22 (PROMPT 4, etapa 1): Grupo/Area, novos status e prazos multiplos.
-- Apenas adicoes (colunas/valores/tabela); as colunas de prazo de "Atividade"
-- permanecem e passam a ser derivadas. IDEMPOTENTE.
-- A view e recriada com DROP + CREATE (mesmas colunas, mesma ordem).

ALTER TYPE "LookupKind" ADD VALUE IF NOT EXISTS 'grupoArea';
ALTER TYPE "StatusConclusao" ADD VALUE IF NOT EXISTS 'EmAndamento';
ALTER TYPE "StatusConclusao" ADD VALUE IF NOT EXISTS 'Recorrente';

ALTER TABLE "Atividade" ADD COLUMN IF NOT EXISTS "grupoAreaIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Atividade" ADD COLUMN IF NOT EXISTS "reabertoEm" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "AtividadePrazo" (
  "id" TEXT NOT NULL,
  "atividadeId" TEXT NOT NULL,
  "modalidade" "ModalidadePrazo" NOT NULL DEFAULT 'Entrega',
  "inicio" TIMESTAMP(3),
  "fim" TIMESTAMP(3),
  "comHora" BOOLEAN NOT NULL DEFAULT false,
  "recorrenciaFreq" "RecorrenciaFrequencia",
  "recorrenciaCada" INTEGER,
  "recorrenciaAte" TIMESTAMP(3),
  "datasEspecificas" TIMESTAMP(3)[] NOT NULL DEFAULT ARRAY[]::TIMESTAMP(3)[],
  "reabrirModo" TEXT,
  "reabrirDias" INTEGER,
  "reabrirEm" TIMESTAMP(3),
  "ordem" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "AtividadePrazo_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AtividadePrazo_atividadeId_idx" ON "AtividadePrazo"("atividadeId");
DO $$ BEGIN
  ALTER TABLE "AtividadePrazo" ADD CONSTRAINT "AtividadePrazo_atividadeId_fkey"
    FOREIGN KEY ("atividadeId") REFERENCES "Atividade"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Backfill: o prazo unico existente vira uma linha (so para quem ainda nao tem).
INSERT INTO "AtividadePrazo"
  ("id","atividadeId","modalidade","inicio","fim","comHora","recorrenciaFreq","recorrenciaCada","recorrenciaAte","ordem")
SELECT 'p' || md5(a."id" || ':prazo0'), a."id", a."modalidadePrazo", a."prazo",
  CASE WHEN a."modalidadePrazo" = 'Janela' THEN a."prazoFim" END,
  (a."prazo"::time <> TIME '00:00'),
  a."recorrenciaFreq", a."recorrenciaCada", a."recorrenciaAte", 0
FROM "Atividade" a
WHERE a."prazo" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "AtividadePrazo" p WHERE p."atividadeId" = a."id");

DROP VIEW IF EXISTS prazo_unificado;

CREATE VIEW prazo_unificado AS
  -- Entrega/execucao: uma data limite por prazo.
  SELECT
    a."userId" AS user_id, 'atividade' AS objeto_tipo, a."id" AS objeto_id,
    'atividade' AS origem_tipo, a."assunto" AS titulo, a."empresaId" AS empresa_id,
    a."unidadeIds" AS unidade_id, p."inicio" AS data, a."prioridade"::text AS prioridade,
    a."status"::text AS status, 'atividade' AS tipo_prazo,
    p."id" AS origem_id, a."tipoAtividadeIds" AS tipo_atividade_ids
  FROM "AtividadePrazo" p JOIN "Atividade" a ON a."id" = p."atividadeId"
  WHERE p."inicio" IS NOT NULL AND a."deletedAt" IS NULL AND p."modalidade" = 'Entrega'
UNION ALL
  SELECT
    a."userId", 'atividade', a."id", 'atividade', a."assunto", a."empresaId", a."unidadeIds",
    p."inicio", a."prioridade"::text, a."status"::text,
    'janelaInicio', p."id" || '#inicio', a."tipoAtividadeIds"
  FROM "AtividadePrazo" p JOIN "Atividade" a ON a."id" = p."atividadeId"
  WHERE p."inicio" IS NOT NULL AND a."deletedAt" IS NULL AND p."modalidade" = 'Janela'
UNION ALL
  SELECT
    a."userId", 'atividade', a."id", 'atividade', a."assunto", a."empresaId", a."unidadeIds",
    p."fim", a."prioridade"::text, a."status"::text,
    'janelaFim', p."id" || '#fim', a."tipoAtividadeIds"
  FROM "AtividadePrazo" p JOIN "Atividade" a ON a."id" = p."atividadeId"
  WHERE p."fim" IS NOT NULL AND a."deletedAt" IS NULL AND p."modalidade" = 'Janela'
UNION ALL
  -- Recorrente por regra: data inicial + N periodos (nao acumulado; ver
  -- 20260818190000). Horizonte de 2 anos sem data de termino.
  SELECT
    a."userId", 'atividade', a."id", 'atividade', a."assunto", a."empresaId", a."unidadeIds",
    occ.data, a."prioridade"::text, a."status"::text,
    'recorrente', p."id" || '#' || to_char(occ.data, 'YYYYMMDDHH24MI'), a."tipoAtividadeIds"
  FROM "AtividadePrazo" p
  JOIN "Atividade" a ON a."id" = p."atividadeId"
  CROSS JOIN LATERAL (
    SELECT p."inicio" + (n * (GREATEST(COALESCE(p."recorrenciaCada", 1), 1)::text || ' ' ||
      CASE p."recorrenciaFreq"
        WHEN 'Diaria'  THEN 'days'
        WHEN 'Semanal' THEN 'weeks'
        WHEN 'Mensal'  THEN 'months'
        ELSE 'years'
      END)::interval) AS data
    FROM generate_series(0,
      CASE p."recorrenciaFreq"
        WHEN 'Diaria'  THEN 730
        WHEN 'Semanal' THEN 104
        WHEN 'Mensal'  THEN 24
        ELSE 2
      END / GREATEST(COALESCE(p."recorrenciaCada", 1), 1)
    ) AS n
  ) occ
  WHERE p."inicio" IS NOT NULL AND a."deletedAt" IS NULL
    AND p."modalidade" = 'Recorrente' AND p."recorrenciaFreq" IS NOT NULL
    AND occ.data <= COALESCE(p."recorrenciaAte", p."inicio" + INTERVAL '2 years')
UNION ALL
  -- Recorrente por datas especificas.
  SELECT
    a."userId", 'atividade', a."id", 'atividade', a."assunto", a."empresaId", a."unidadeIds",
    d.data, a."prioridade"::text, a."status"::text,
    'recorrente', p."id" || '#' || to_char(d.data, 'YYYYMMDDHH24MI'), a."tipoAtividadeIds"
  FROM "AtividadePrazo" p
  JOIN "Atividade" a ON a."id" = p."atividadeId"
  CROSS JOIN LATERAL unnest(p."datasEspecificas") AS d(data)
  WHERE a."deletedAt" IS NULL AND p."modalidade" = 'Recorrente'
UNION ALL
  -- Reabertura: aparece na data de reabertura (calculada enquanto concluida;
  -- fixada em reabertoEm depois que o servidor reabriu).
  SELECT
    a."userId", 'atividade', a."id", 'atividade', a."assunto", a."empresaId", a."unidadeIds",
    COALESCE(a."reabertoEm",
      CASE WHEN p."reabrirModo" = 'data' THEN p."reabrirEm"
           WHEN p."reabrirModo" = 'dias' AND a."concluidoEm" IS NOT NULL
             THEN a."concluidoEm" + (COALESCE(p."reabrirDias", 0)::text || ' days')::interval END),
    a."prioridade"::text, a."status"::text,
    'reaberto', p."id" || '#reaberto', a."tipoAtividadeIds"
  FROM "AtividadePrazo" p JOIN "Atividade" a ON a."id" = p."atividadeId"
  WHERE a."deletedAt" IS NULL AND p."reabrirModo" IS NOT NULL
    AND (a."status" = 'Concluido' OR a."reabertoEm" IS NOT NULL)
    AND COALESCE(a."reabertoEm",
      CASE WHEN p."reabrirModo" = 'data' THEN p."reabrirEm"
           WHEN p."reabrirModo" = 'dias' AND a."concluidoEm" IS NOT NULL
             THEN a."concluidoEm" + (COALESCE(p."reabrirDias", 0)::text || ' days')::interval END) IS NOT NULL
UNION ALL
  SELECT
    a."userId", 'atividade', a."id",
    'checklist', c."texto", a."empresaId", a."unidadeIds",
    c."prazo", a."prioridade"::text,
    CASE WHEN c."concluido" THEN 'Concluido' ELSE 'Pendente' END,
    'checklist', c."id", a."tipoAtividadeIds"
  FROM "ChecklistItem" c
  JOIN "Atividade" a ON a."id" = c."atividadeId"
  WHERE c."prazo" IS NOT NULL AND a."deletedAt" IS NULL
UNION ALL
  SELECT
    g."userId", 'atividadeGeral', g."id",
    'atividadeGeral', g."assunto", g."empresaId", g."unidadeIds",
    g."prazo", g."prioridade"::text, g."status",
    'atividade', g."id", NULL
  FROM "AtividadeGeral" g
  WHERE g."prazo" IS NOT NULL
UNION ALL
  SELECT
    g."userId", 'atividadeGeral', g."id",
    'checklist', ci."texto",
    ci."empresaId",
    CASE WHEN ci."unidadeId" IS NULL THEN ARRAY[]::text[] ELSE ARRAY[ci."unidadeId"] END,
    ci."prazo", ci."prioridade"::text, ci."status"::text,
    'checklist', ci."id", NULL
  FROM "ChecklistGeralItem" ci
  JOIN "AtividadeGeral" g ON g."id" = ci."atividadeGeralId"
  WHERE ci."prazo" IS NOT NULL
UNION ALL
  SELECT
    a."userId", 'atividade', a."id",
    'proposta', a."assunto", a."empresaId", a."unidadeIds",
    p."prazoFim", a."prioridade"::text, a."status"::text,
    'proposta', p."id", a."tipoAtividadeIds"
  FROM "Proposta" p
  JOIN "Atividade" a ON a."id" = p."atividadeId"
  WHERE p."prazoFim" IS NOT NULL AND a."deletedAt" IS NULL
UNION ALL
  SELECT
    r."userId", 'registro', r."id",
    'registro', COALESCE(NULLIF(r."assunto", ''), r."nome"),
    r."empresaId",
    CASE WHEN r."unidadeId" IS NULL THEN ARRAY[]::text[] ELSE ARRAY[r."unidadeId"] END,
    r."prazo", NULL::text, NULL::text,
    'registro', r."id", NULL
  FROM "Registro" r
  WHERE r."prazo" IS NOT NULL AND r."deletedAt" IS NULL;
