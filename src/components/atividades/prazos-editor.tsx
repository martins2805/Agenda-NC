"use client";

import { Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MODALIDADE_PRAZO_OPTIONS,
  MODALIDADE_PRAZO_LABELS,
  RECORRENCIA_FREQ_OPTIONS,
  RECORRENCIA_FREQ_LABELS,
  recorrenciaLabel,
} from "@/lib/types";
import type { ModalidadePrazo, PrazoAtividade, RecorrenciaFrequencia } from "@/lib/types";

export function makePrazoId(): string {
  return `prz-${crypto.randomUUID()}`;
}

export function emptyPrazo(modalidade: ModalidadePrazo = "Entrega"): PrazoAtividade {
  return {
    id: makePrazoId(),
    modalidade,
    inicio: null,
    fim: null,
    comHora: false,
    recorrenciaFreq: null,
    recorrenciaCada: null,
    recorrenciaAte: null,
    datasEspecificas: [],
    reabrirModo: null,
    reabrirDias: null,
    reabrirEm: null,
  };
}

// Horário é opcional (D22): sem horário o campo é só data; com horário,
// datetime-local. Ao alternar, preserva a data e descarta/zera a hora.
function toDate(v: string | null) {
  return v ? v.slice(0, 10) : null;
}
function withTime(v: string | null) {
  return v ? (v.length > 10 ? v : `${v}T09:00`) : null;
}

interface PrazosEditorProps {
  prazos: PrazoAtividade[];
  onChange: (prazos: PrazoAtividade[]) => void;
}

export function PrazosEditor({ prazos, onChange }: PrazosEditorProps) {
  const update = (id: string, patch: Partial<PrazoAtividade>) =>
    onChange(prazos.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <Label>Prazos</Label>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...prazos, emptyPrazo()])}>
          <Plus className="size-3.5" /> Adicionar prazo
        </Button>
      </div>

      {prazos.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Nenhum prazo. Adicione quantos precisar, de qualquer modalidade.
        </p>
      )}

      {prazos.map((p) => {
        const tipo = p.comHora ? "datetime-local" : "date";
        const fmt = (v: string | null) => (p.comHora ? withTime(v) : toDate(v)) ?? "";
        return (
          <div key={p.id} className="flex flex-col gap-2 rounded-lg border border-border/70 p-2.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <div className="flex flex-col gap-1">
                <Label className="text-xs">Tipo de prazo</Label>
                <Select
                  value={p.modalidade}
                  onValueChange={(v) => update(p.id, { modalidade: v as ModalidadePrazo })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MODALIDADE_PRAZO_OPTIONS.map((m) => (
                      <SelectItem key={m} value={m}>
                        {MODALIDADE_PRAZO_LABELS[m]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex items-center gap-1.5 pb-2 text-xs">
                <input
                  type="checkbox"
                  checked={p.comHora}
                  onChange={(e) => {
                    const comHora = e.target.checked;
                    update(p.id, {
                      comHora,
                      inicio: comHora ? withTime(p.inicio) : toDate(p.inicio),
                      fim: comHora ? withTime(p.fim) : toDate(p.fim),
                      datasEspecificas: p.datasEspecificas.map((d) => (comHora ? withTime(d) : toDate(d)) as string),
                    });
                  }}
                />
                Com horário
              </label>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remover prazo"
                onClick={() => onChange(prazos.filter((x) => x.id !== p.id))}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>

            {p.modalidade === "Janela" ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <Label className="text-xs">Início da janela</Label>
                  <Input
                    type={tipo}
                    value={fmt(p.inicio)}
                    onChange={(e) => update(p.id, { inicio: e.target.value || null, fim: e.target.value ? p.fim : null })}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label className="text-xs">Fim da janela</Label>
                  <Input
                    type={tipo}
                    min={fmt(p.inicio) || undefined}
                    disabled={!p.inicio}
                    value={fmt(p.fim)}
                    onChange={(e) => update(p.id, { fim: e.target.value || null })}
                  />
                </div>
              </div>
            ) : p.modalidade === "Recorrente" ? (
              <RecorrenciaCampos p={p} tipo={tipo} fmt={fmt} update={update} />
            ) : (
              <div className="flex flex-col gap-1">
                <Label className="text-xs">Data</Label>
                <Input type={tipo} value={fmt(p.inicio)} onChange={(e) => update(p.id, { inicio: e.target.value || null })} />
              </div>
            )}

            <Reabertura p={p} update={update} />
          </div>
        );
      })}
    </div>
  );
}

function RecorrenciaCampos({
  p,
  tipo,
  fmt,
  update,
}: {
  p: PrazoAtividade;
  tipo: string;
  fmt: (v: string | null) => string;
  update: (id: string, patch: Partial<PrazoAtividade>) => void;
}) {
  const porDatas = p.datasEspecificas.length > 0 || p.recorrenciaFreq === null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-1.5 text-xs">
        <Button
          type="button"
          size="sm"
          variant={!porDatas ? "default" : "outline"}
          onClick={() => update(p.id, { datasEspecificas: [], recorrenciaFreq: p.recorrenciaFreq ?? "Semanal" })}
        >
          Por regra
        </Button>
        <Button
          type="button"
          size="sm"
          variant={porDatas ? "default" : "outline"}
          onClick={() => update(p.id, { recorrenciaFreq: null, recorrenciaCada: null, recorrenciaAte: null, datasEspecificas: p.datasEspecificas.length ? p.datasEspecificas : [""] })}
        >
          Datas específicas
        </Button>
      </div>

      {porDatas ? (
        <div className="flex flex-col gap-1.5">
          {p.datasEspecificas.map((d, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <Input
                type={tipo}
                value={fmt(d || null)}
                onChange={(e) =>
                  update(p.id, {
                    datasEspecificas: p.datasEspecificas.map((x, j) => (j === i ? e.target.value : x)),
                  })
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remover data"
                onClick={() => update(p.id, { datasEspecificas: p.datasEspecificas.filter((_, j) => j !== i) })}
              >
                <X className="size-4" />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => update(p.id, { datasEspecificas: [...p.datasEspecificas, ""] })}
          >
            <Plus className="size-3.5" /> Adicionar data
          </Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Primeira ocorrência</Label>
              <Input type={tipo} value={fmt(p.inicio)} onChange={(e) => update(p.id, { inicio: e.target.value || null })} />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Repetir até (opcional)</Label>
              <Input
                type="date"
                min={toDate(p.inicio) ?? undefined}
                value={p.recorrenciaAte ?? ""}
                onChange={(e) => update(p.id, { recorrenciaAte: e.target.value || null })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-xs">A cada</Label>
              <Input
                type="number"
                min={1}
                value={p.recorrenciaCada ?? 1}
                onChange={(e) => update(p.id, { recorrenciaCada: Math.max(Number(e.target.value) || 1, 1) })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Periodicidade</Label>
              <Select
                value={p.recorrenciaFreq ?? ""}
                onValueChange={(v) => update(p.id, { recorrenciaFreq: v as RecorrenciaFrequencia })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecionar" />
                </SelectTrigger>
                <SelectContent>
                  {RECORRENCIA_FREQ_OPTIONS.map((f) => (
                    <SelectItem key={f} value={f}>
                      {RECORRENCIA_FREQ_LABELS[f][(p.recorrenciaCada ?? 1) === 1 ? "singular" : "plural"]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {p.recorrenciaFreq && (
            <p className="text-xs text-muted-foreground">
              {recorrenciaLabel(p.recorrenciaFreq, p.recorrenciaCada)}
              {p.recorrenciaAte ? `, até ${p.recorrenciaAte.split("-").reverse().join("/")}` : ", sem término (ocorrências geradas por 2 anos)"}.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Reabertura({
  p,
  update,
}: {
  p: PrazoAtividade;
  update: (id: string, patch: Partial<PrazoAtividade>) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-2 border-t border-border/50 pt-2">
      <label className="flex items-center gap-1.5 text-xs">
        <input
          type="checkbox"
          checked={p.reabrirModo !== null}
          onChange={(e) =>
            update(p.id, e.target.checked ? { reabrirModo: "dias", reabrirDias: 7 } : { reabrirModo: null, reabrirDias: null, reabrirEm: null })
          }
        />
        Reabrir se concluído, em:
      </label>
      {p.reabrirModo !== null && (
        <>
          <Select
            value={p.reabrirModo}
            onValueChange={(v) => update(p.id, { reabrirModo: v as "dias" | "data" })}
          >
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="dias">Contagem de dias</SelectItem>
              <SelectItem value="data">Data específica</SelectItem>
            </SelectContent>
          </Select>
          {p.reabrirModo === "dias" ? (
            <Input
              type="number"
              min={1}
              className="w-24"
              value={p.reabrirDias ?? 1}
              onChange={(e) => update(p.id, { reabrirDias: Math.max(Number(e.target.value) || 1, 1) })}
            />
          ) : (
            <Input
              type="date"
              className="w-40"
              value={p.reabrirEm ?? ""}
              onChange={(e) => update(p.id, { reabrirEm: e.target.value || null })}
            />
          )}
        </>
      )}
    </div>
  );
}
