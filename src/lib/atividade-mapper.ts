import type {
  AtividadeGeral as DbAtividadeGeral,
  Atividade as DbAtividade,
  Proposta as DbProposta,
  ChecklistItem as DbChecklistItem,
  ChecklistGeralItem as DbChecklistGeralItem,
  Link as DbLink,
  Anexo as DbAnexo,
  AtividadePrazo as DbPrazo,
  Historico as DbHistorico,
  StatusConclusao as DbStatus,
  Prioridade as DbPrioridade,
} from "@/generated/prisma/client";
import type {
  Atividade,
  AtividadeGeral,
  ChecklistGeralItem,
  Proposta,
  ChecklistItem,
  Link,
  Anexo,
  PrazoAtividade,
  HistoricoEntry,
  StatusConclusao,
  Prioridade,
} from "@/lib/types";

const STATUS_TO_DB: Record<StatusConclusao, DbStatus> = {
  Pendente: "Pendente",
  "Aguardando retorno interno": "AguardandoRetornoInterno",
  "Aguardando retorno cliente": "AguardandoRetornoCliente",
  Concluído: "Concluido",
  "Em andamento": "EmAndamento",
  Recorrente: "Recorrente",
};

// Exportados para tradução do valor cru do enum quando ele vem de fora do
// Prisma Client (ex.: a view prazo_unificado, lida via $queryRaw::text em
// src/app/api/prazos/route.ts e traduzida em src/lib/prazo-filters.ts).
export const STATUS_FROM_DB: Record<DbStatus, StatusConclusao> = {
  Pendente: "Pendente",
  AguardandoRetornoInterno: "Aguardando retorno interno",
  AguardandoRetornoCliente: "Aguardando retorno cliente",
  Concluido: "Concluído",
  EmAndamento: "Em andamento",
  Recorrente: "Recorrente",
};

const PRIORIDADE_TO_DB: Record<Prioridade, DbPrioridade> = {
  Urgente: "Urgente",
  Importante: "Importante",
  Médio: "Medio",
  Baixo: "Baixo",
};

export const PRIORIDADE_FROM_DB: Record<DbPrioridade, Prioridade> = {
  Urgente: "Urgente",
  Importante: "Importante",
  Medio: "Médio",
  Baixo: "Baixo",
};

// Builds a "YYYY-MM-DDTHH:mm" string from the Date's *local* components,
// matching how `new Date("YYYY-MM-DDTHH:mm")` parsed it on write. Using
// `toISOString()` here would convert through UTC and shift the displayed
// time by the server's timezone offset.
export function toLocalDateTimeString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function statusToDb(status: StatusConclusao): DbStatus {
  return STATUS_TO_DB[status];
}

export function prioridadeToDb(prioridade: Prioridade): DbPrioridade {
  return PRIORIDADE_TO_DB[prioridade];
}

type FullDbAtividade = DbAtividade & {
  prazos: DbPrazo[];
  propostas: DbProposta[];
  checklist: DbChecklistItem[];
  links: DbLink[];
  anexos: DbAnexo[];
};

export function atividadeFromDb(a: FullDbAtividade): Atividade {
  return {
    id: a.id,
    empresaId: a.empresaId,
    grupoAreaIds: a.grupoAreaIds,
    unidadeIds: a.unidadeIds,
    prazos: a.prazos.sort((x, y) => x.ordem - y.ordem).map(prazoFromDb),
    reabertoEm: a.reabertoEm ? a.reabertoEm.toISOString() : null,
    assunto: a.assunto,
    tipoAtividadeIds: a.tipoAtividadeIds,
    emailConteudo: a.emailConteudo,
    oportunidadeTexto: a.oportunidadeTexto,
    contato: a.contato,
    prazo: a.prazo ? toLocalDateTimeString(a.prazo) : null,
    prazoFim: a.prazoFim ? toLocalDateTimeString(a.prazoFim) : null,
    modalidadePrazo: a.modalidadePrazo,
    recorrenciaFreq: a.recorrenciaFreq,
    recorrenciaCada: a.recorrenciaCada,
    recorrenciaAte: a.recorrenciaAte ? toLocalDateTimeString(a.recorrenciaAte) : null,
    descricao: a.descricao,
    alinhamentos: a.alinhamentos,
    status: STATUS_FROM_DB[a.status],
    prioridade: PRIORIDADE_FROM_DB[a.prioridade],
    createdAt: a.createdAt.toISOString(),
    deletedAt: a.deletedAt ? a.deletedAt.toISOString() : null,
    concluidoEm: a.concluidoEm ? a.concluidoEm.toISOString() : null,
    propostas: a.propostas
      .sort((x, y) => x.numero - y.numero)
      .map(propostaFromDb),
    checklist: a.checklist
      .sort((x, y) => x.ordem - y.ordem)
      .map(checklistItemFromDb),
    links: a.links.sort((x, y) => x.ordem - y.ordem).map(linkFromDb),
    anexos: a.anexos.map(anexoFromDb),
  };
}

// Horário é opcional (D22): sem comHora o valor é só a data.
function dataParaCliente(d: Date | null, comHora: boolean): string | null {
  if (!d) return null;
  const s = toLocalDateTimeString(d);
  return comHora ? s : s.slice(0, 10);
}

function prazoFromDb(p: DbPrazo): PrazoAtividade {
  return {
    id: p.id,
    modalidade: p.modalidade,
    inicio: dataParaCliente(p.inicio, p.comHora),
    fim: dataParaCliente(p.fim, p.comHora),
    comHora: p.comHora,
    recorrenciaFreq: p.recorrenciaFreq,
    recorrenciaCada: p.recorrenciaCada,
    recorrenciaAte: p.recorrenciaAte ? toLocalDateTimeString(p.recorrenciaAte).slice(0, 10) : null,
    datasEspecificas: p.datasEspecificas.map((d) => dataParaCliente(d, p.comHora) as string),
    reabrirModo: p.reabrirModo === "dias" || p.reabrirModo === "data" ? p.reabrirModo : null,
    reabrirDias: p.reabrirDias,
    reabrirEm: p.reabrirEm ? toLocalDateTimeString(p.reabrirEm).slice(0, 10) : null,
  };
}

// D22: linhas de AtividadePrazo a gravar + colunas legadas derivadas (prazo =
// menor data), para ordenação/filtros/dashboard continuarem funcionando.
export function prazosToDb(a: Atividade) {
  const lista = (a.prazos ?? []).filter(
    (p) => p.inicio || p.datasEspecificas.length > 0
  );
  const rows = lista.map((p, ordem) => ({
    id: p.id,
    modalidade: p.modalidade,
    inicio: p.inicio ? new Date(p.inicio) : null,
    fim: p.modalidade === "Janela" && p.fim ? new Date(p.fim) : null,
    comHora: p.comHora,
    recorrenciaFreq: p.modalidade === "Recorrente" ? p.recorrenciaFreq : null,
    recorrenciaCada:
      p.modalidade === "Recorrente" && p.recorrenciaFreq ? Math.max(p.recorrenciaCada ?? 1, 1) : null,
    recorrenciaAte: p.modalidade === "Recorrente" && p.recorrenciaAte ? new Date(p.recorrenciaAte) : null,
    datasEspecificas:
      p.modalidade === "Recorrente" ? p.datasEspecificas.filter(Boolean).map((d) => new Date(d)) : [],
    reabrirModo: p.reabrirModo,
    reabrirDias: p.reabrirModo === "dias" ? Math.max(p.reabrirDias ?? 1, 1) : null,
    reabrirEm: p.reabrirModo === "data" && p.reabrirEm ? new Date(p.reabrirEm) : null,
    ordem,
  }));
  const datas = rows
    .flatMap((r) => [r.inicio, ...r.datasEspecificas])
    .filter((d): d is Date => !!d)
    .sort((x, y) => x.getTime() - y.getTime());
  const primeiro = rows[0];
  return {
    rows,
    legado: {
      modalidadePrazo: primeiro?.modalidade ?? ("Entrega" as const),
      prazo: datas[0] ?? null,
      prazoFim: primeiro?.fim ?? null,
      recorrenciaFreq: primeiro?.recorrenciaFreq ?? null,
      recorrenciaCada: primeiro?.recorrenciaCada ?? null,
      recorrenciaAte: primeiro?.recorrenciaAte ?? null,
    },
  };
}

function linkFromDb(l: DbLink): Link {
  return { id: l.id, titulo: l.titulo, url: l.url };
}

function anexoFromDb(a: DbAnexo): Anexo {
  return {
    id: a.id,
    nomeOriginal: a.nomeOriginal,
    mimeType: a.mimeType,
    tamanho: a.tamanho,
    createdAt: a.createdAt.toISOString(),
  };
}

// Traduz o valor bruto gravado (enum do banco) para o rótulo em português
// exibido na tela — status/prioridade viram texto legível; prazo fica como
// ISO (o cliente formata a data/hora local).
function traduzirValorHistorico(campo: string, valor: string | null): string | null {
  if (valor === null) return null;
  if (campo === "status") return STATUS_FROM_DB[valor as DbStatus] ?? valor;
  if (campo === "prioridade") return PRIORIDADE_FROM_DB[valor as DbPrioridade] ?? valor;
  return valor;
}

export function historicoFromDb(h: DbHistorico): HistoricoEntry {
  return {
    id: h.id,
    campo: h.campo as HistoricoEntry["campo"],
    valorAnterior: traduzirValorHistorico(h.campo, h.valorAnterior),
    valorNovo: traduzirValorHistorico(h.campo, h.valorNovo),
    createdAt: h.createdAt.toISOString(),
  };
}

function propostaFromDb(p: DbProposta): Proposta {
  return {
    id: p.id,
    numero: p.numero,
    servicoProdutoIds: p.servicoProdutoIds,
    escopoIds: p.escopoIds,
    amostragemIds: p.amostragemIds,
    quantidade: p.quantidade,
    valorUnitario: p.valorUnitario,
    valorTotal: p.valorTotal,
    tipo: p.tipo,
    detalhe: p.detalhe,
    observacao: p.observacao,
    prazoInicio: p.prazoInicio ? p.prazoInicio.toISOString().slice(0, 10) : null,
    prazoFim: p.prazoFim ? p.prazoFim.toISOString().slice(0, 10) : null,
    statusNegociacao: p.statusNegociacao as Proposta["statusNegociacao"],
  };
}

function checklistItemFromDb(c: DbChecklistItem): ChecklistItem {
  return {
    id: c.id,
    texto: c.texto,
    concluido: c.concluido,
    prazo: c.prazo ? c.prazo.toISOString().slice(0, 10) : null,
    parentId: c.parentId,
  };
}

export function orderChecklistForInsert<T extends { parentId?: string | null; ordem: number }>(
  items: T[]
): T[] {
  const byParent = new Map<string | null, T[]>();
  for (const item of items) {
    const key = item.parentId ?? null;
    byParent.set(key, [...(byParent.get(key) ?? []), item]);
  }
  const ordered: T[] = [];
  function visit(parentId: string | null) {
    for (const item of (byParent.get(parentId) ?? []).sort((a, b) => a.ordem - b.ordem)) {
      ordered.push(item);
      visit((item as T & { id?: string }).id ?? null);
    }
  }
  visit(null);
  return ordered.map((item, ordem) => ({ ...item, ordem }));
}

type FullDbAtividadeGeral = DbAtividadeGeral & {
  checklist: DbChecklistGeralItem[];
};

export function atividadeGeralFromDb(
  a: FullDbAtividadeGeral,
  atividadeIds: string[] = []
): AtividadeGeral {
  return {
    id: a.id,
    empresaId: a.empresaId,
    unidadeIds: a.unidadeIds,
    tipoIds: a.tipoIds,
    assunto: a.assunto,
    vinculos: a.vinculos,
    prazo: a.prazo ? a.prazo.toISOString().slice(0, 10) : null,
    descricao: a.descricao,
    status: a.status as AtividadeGeral["status"],
    prioridade: PRIORIDADE_FROM_DB[a.prioridade],
    setorIds: a.setorIds,
    createdAt: a.createdAt.toISOString(),
    checklist: a.checklist
      .sort((x, y) => x.ordem - y.ordem)
      .map(checklistGeralItemFromDb),
    atividadeIds,
  };
}

function checklistGeralItemFromDb(c: DbChecklistGeralItem): ChecklistGeralItem {
  return {
    id: c.id,
    parentId: c.parentId,
    texto: c.texto,
    status: c.status as ChecklistGeralItem["status"],
    prioridade: PRIORIDADE_FROM_DB[c.prioridade],
    prazo: c.prazo ? c.prazo.toISOString().slice(0, 10) : null,
    empresaId: c.empresaId,
    unidadeId: c.unidadeId,
  };
}
