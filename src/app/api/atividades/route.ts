import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { atividadeFromDb, statusToDb, prioridadeToDb, prazosToDb } from "@/lib/atividade-mapper";
import { syncKnowledgeChunk, serializeAtividade } from "@/lib/knowledge-sync";
import type { Atividade } from "@/lib/types";

const include = { prazos: true, propostas: true, checklist: true, links: true, anexos: true };

// D22: atividade concluída cujo prazo tem "reabertura" volta a Pendente quando
// a data chega, com a marca reabertoEm (o calendário/dashboard mostram "Reaberto").
async function reabrirVencidas(userId: string) {
  const agora = new Date();
  const concluidas = await prisma.atividade.findMany({
    where: {
      userId,
      deletedAt: null,
      status: "Concluido",
      prazos: { some: { reabrirModo: { not: null } } },
    },
    select: { id: true, concluidoEm: true, prazos: { select: { reabrirModo: true, reabrirDias: true, reabrirEm: true } } },
  });
  for (const a of concluidas) {
    const datas = a.prazos
      .map((p) =>
        p.reabrirModo === "data"
          ? p.reabrirEm
          : p.reabrirModo === "dias" && a.concluidoEm
            ? new Date(a.concluidoEm.getTime() + (p.reabrirDias ?? 0) * 86_400_000)
            : null
      )
      .filter((d): d is Date => !!d && d <= agora)
      .sort((x, y) => x.getTime() - y.getTime());
    if (datas.length === 0) continue;
    await prisma.atividade.update({
      where: { id: a.id },
      data: { status: "Pendente", concluidoEm: null, reabertoEm: datas[0] },
    });
  }
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const trash = new URL(request.url).searchParams.get("trash") === "1";

  if (!trash) await reabrirVencidas(userId);

  const atividades = await prisma.atividade.findMany({
    where: { userId, deletedAt: trash ? { not: null } : null },
    include,
    orderBy: trash ? { deletedAt: "desc" } : { createdAt: "desc" },
  });
  return NextResponse.json(atividades.map(atividadeFromDb));
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  const body = (await request.json()) as Atividade;
  const { rows: prazoRows, legado } = prazosToDb(body);

  const created = await prisma.atividade.create({
    data: {
      id: body.id,
      userId,
      empresaId: body.empresaId,
      grupoAreaIds: body.grupoAreaIds ?? [],
      unidadeIds: body.unidadeIds,
      assunto: body.assunto,
      tipoAtividadeIds: body.tipoAtividadeIds,
      emailConteudo: body.emailConteudo,
      oportunidadeTexto: body.oportunidadeTexto,
      contato: body.contato,
      ...legado,
      prazos: { create: prazoRows },
      descricao: body.descricao,
      alinhamentos: body.alinhamentos,
      status: statusToDb(body.status),
      prioridade: prioridadeToDb(body.prioridade),
      concluidoEm: body.status === "Concluído" ? new Date() : null,
      propostas: {
        create: body.propostas.map((p) => ({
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
          prazoInicio: p.prazoInicio ? new Date(p.prazoInicio) : null,
          prazoFim: p.prazoFim ? new Date(p.prazoFim) : null,
          statusNegociacao: p.statusNegociacao,
        })),
      },
      checklist: {
        create: body.checklist.map((c, i) => ({
          id: c.id,
          texto: c.texto,
          concluido: c.concluido,
          parentId: c.parentId ?? null,
          ordem: i,
          prazo: c.prazo ? new Date(c.prazo) : null,
        })),
      },
      links: {
        create: body.links.map((l, i) => ({
          id: l.id,
          titulo: l.titulo,
          url: l.url,
          ordem: i,
        })),
      },
    },
    include,
  });

  serializeAtividade(created)
    .then((content) => syncKnowledgeChunk(userId, "atividade", created.id, content))
    .catch((error) => console.error("Falha ao indexar atividade", error));

  return NextResponse.json(atividadeFromDb(created), { status: 201 });
}
