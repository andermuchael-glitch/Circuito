import { useEffect, useMemo, useState } from "react";
import { arrancadaNoPeriodo, qtd, useDelivery, type Comanda, type Corrida } from "@/lib/delivery-store";
import { brl, clock, duration, kmLabel } from "@/lib/format";
import { cn } from "@/lib/cn";

type Periodo = "dia" | "mes" | "ano";
type Visualizacao = "corridas" | "comandas" | "tudo";

const periodos: { id: Periodo; label: string }[] = [
  { id: "dia", label: "Dia" },
  { id: "mes", label: "Mês" },
  { id: "ano", label: "Ano" },
];

function shift(date: Date, periodo: Periodo, dir: -1 | 1) {
  const next = new Date(date);
  if (periodo === "dia") next.setDate(next.getDate() + dir);
  else if (periodo === "mes") next.setMonth(next.getMonth() + dir);
  else next.setFullYear(next.getFullYear() + dir);
  return next;
}

function samePeriod(ts: number, periodo: Periodo, cursor: Date) {
  const date = new Date(ts);
  if (periodo === "dia") return date.toDateString() === cursor.toDateString();
  if (periodo === "mes") return date.getMonth() === cursor.getMonth() && date.getFullYear() === cursor.getFullYear();
  return date.getFullYear() === cursor.getFullYear();
}

function periodLabel(periodo: Periodo, cursor: Date) {
  if (periodo === "dia") {
    return cursor.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
  }
  if (periodo === "mes") {
    return cursor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  }
  return String(cursor.getFullYear());
}

export function KmPanel() {
  const comandas = useDelivery((state) => state.comandas);
  const corridas = useDelivery((state) => state.corridas);
  const arrancadas = useDelivery((state) => state.arrancadas);
  const ativaId = useDelivery((state) => state.ativaId);
  const [periodo, setPeriodo] = useState<Periodo>("dia");
  const [visualizacao, setVisualizacao] = useState<Visualizacao>("tudo");
  const [cursor, setCursor] = useState(() => new Date());
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const focusDay = useDelivery((state) => state.focusDay);

  useEffect(() => {
    if (!focusDay) return;
    setPeriodo("dia");
    setCursor(new Date(focusDay));
    useDelivery.setState({ focusDay: null });
  }, [focusDay]);

  const entregues = useMemo(
    () => comandas.filter((item) => item.deliveredAt && samePeriod(item.deliveredAt, periodo, cursor)),
    [comandas, periodo, cursor],
  );
  const saidas = useMemo(
    () =>
      corridas
        .filter((item) => samePeriod(item.startedAt, periodo, cursor))
        .slice()
        .sort((a, b) => b.startedAt - a.startedAt),
    [corridas, periodo, cursor],
  );
  const comandasDoPeriodo = useMemo(
    () =>
      comandas
        .filter((item) => samePeriod(item.deliveredAt ?? item.createdAt, periodo, cursor))
        .slice()
        .sort((a, b) => (b.deliveredAt ?? b.createdAt) - (a.deliveredAt ?? a.createdAt)),
    [comandas, periodo, cursor],
  );
  const taxas = entregues.reduce((sum, item) => sum + item.valor, 0);
  const entregas = entregues.reduce((sum, item) => sum + qtd(item), 0);
  const arrancada = arrancadaNoPeriodo(arrancadas, (key) => {
    const [year, month, day] = key.split("-").map(Number);
    const when = new Date(year, (month || 1) - 1, day || 1, 12).getTime();
    return samePeriod(when, periodo, cursor);
  });
  const total = taxas + arrancada;
  const km = saidas.reduce((sum, item) => sum + item.km, 0);
  const rows = useMemo(() => bars(periodo, cursor, saidas), [periodo, cursor, saidas]);
  const compartilharRelatorio = async () => {
    const inicio = periodo === "dia"
      ? new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()).getTime()
      : periodo === "mes"
        ? new Date(cursor.getFullYear(), cursor.getMonth(), 1).getTime()
        : new Date(cursor.getFullYear(), 0, 1).getTime();
    const fim = periodo === "dia"
      ? inicio + 86400000
      : periodo === "mes"
        ? new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1).getTime()
        : new Date(cursor.getFullYear() + 1, 0, 1).getTime();
    const itens = comandas
      .filter((item) => item.status === "entregue" && item.deliveredAt && item.deliveredAt >= inicio && item.deliveredAt < fim)
      .map((item) => ({
        // Usa o mesmo número exibido em destaque no cartão de comanda.
        // item.numero é apenas o identificador interno (ex.: C-1309).
        numero: item.cliente?.trim() || item.numero,
        data: item.deliveredAt!,
        valor: item.valor,
        quantidade: qtd(item),
      }));
    const dias = new Map<string, { taxas: number; entregas: number; comandas: number }>();
    for (const item of itens) {
      const key = new Date(item.data).toLocaleDateString("sv-SE");
      const atual = dias.get(key) ?? { taxas: 0, entregas: 0, comandas: 0 };
      atual.taxas += item.valor;
      atual.entregas += item.quantidade;
      atual.comandas += 1;
      dias.set(key, atual);
    }
    const arrancadaDias = Object.entries(arrancadas ?? {}).filter(([key]) => {
      const [year, month, day] = key.split("-").map(Number);
      const stamp = new Date(year, (month || 1) - 1, day || 1, 12).getTime();
      return stamp >= inicio && stamp < fim;
    });
    // Inclui também dias em que houve apenas arrancada, sem comandas entregues.
    for (const [key] of arrancadaDias) {
      if (!dias.has(key)) dias.set(key, { taxas: 0, entregas: 0, comandas: 0 });
    }
    const snapshot = {
      versao: 1,
      geradoEm: Date.now(),
      inicio,
      fim,
      periodo: periodo === "dia" ? "Dia" : periodo === "mes" ? "Mês" : "Ano",
      comandas: itens,
      dias: Array.from(dias.entries()).map(([data, value]) => ({ data, ...value })),
      arrancadas: arrancadaDias.map(([data, valor]) => ({ data, valor })),
    };
    try {
      if (!("CompressionStream" in window)) {
        throw new Error("Este navegador não oferece suporte à compactação necessária para compartilhar relatórios grandes. Atualize o navegador e tente novamente.");
      }
      const compressed = await new Response(
        new Blob([JSON.stringify(snapshot)]).stream().pipeThrough(new CompressionStream("gzip")),
      ).arrayBuffer();
      const bytes = new Uint8Array(compressed);
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      }
      const encoded = "gz." + btoa(binary);
      const url = new URL(`${window.location.origin}${import.meta.env.BASE_URL}relatorio`);
      url.searchParams.set("d", encoded);
      if (url.toString().length > 7500) {
        throw new Error("O relatório ainda ficou muito grande para compartilhar por link. Tente dividir o período.");
      }
      if (navigator.share) await navigator.share({ title: "Relatório Route377", url: url.toString() });
      else {
        await navigator.clipboard.writeText(url.toString());
        alert("Link do relatório copiado. Envie para quem precisa consultar.");
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      if (error instanceof Error && (error.message.includes("compactação") || error.message.includes("muito grande"))) {
        alert(error.message);
        return;
      }
      try {
        const url = new URL(`${window.location.origin}${import.meta.env.BASE_URL}relatorio`);
        alert("Não foi possível compartilhar automaticamente. Tente novamente ou copie o link pelo navegador.");
        await navigator.clipboard.writeText(url.toString());
      } catch {
        alert("Não foi possível gerar o link. Verifique a conexão e tente novamente.");
      }
    }
  };


  return (
    <div className="scroll h-full min-h-0 overflow-y-auto px-4 py-4">
      <div className="flex gap-2">
        {periodos.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setPeriodo(item.id);
              setCursor(new Date());
            }}
            className={cn(
              "h-10 flex-1 rounded-full text-sm font-semibold",
              periodo === item.id ? "bg-paper text-ink" : "bg-raised text-muted",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="Anterior"
          onClick={() => setCursor((current) => shift(current, periodo, -1))}
          className="grid h-10 w-10 place-items-center rounded-full border border-line"
        >
          ‹
        </button>
        <p className="text-center text-sm font-medium capitalize">{periodLabel(periodo, cursor)}</p>
        <button
          type="button"
          aria-label="Próximo"
          onClick={() => setCursor((current) => shift(current, periodo, 1))}
          className="grid h-10 w-10 place-items-center rounded-full border border-line"
        >
          ›
        </button>
      </div>

      <button type="button" onClick={() => void compartilharRelatorio()} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full border border-signal/40 bg-signal/10 text-sm font-semibold text-signal">Compartilhar relatório por link</button>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-raised px-3 py-3">
          <p className="text-xs text-muted">Total do período</p>
          <p className="mt-1 font-display text-4xl leading-none tracking-wide text-signal">{brl(total)}</p>
          <p className="mt-2 text-sm text-muted">
            {entregas} {entregas === 1 ? "entrega" : "entregas"}
          </p>
        </div>
        <div className="rounded-2xl bg-raised px-3 py-3">
          <p className="text-xs text-muted">Km rodados</p>
          <p className="mt-1 font-display text-4xl leading-none tracking-wide">{kmLabel(km)}</p>
          <p className="mt-2 text-sm text-muted">
            {saidas.length} {saidas.length === 1 ? "saída" : "saídas"}
          </p>
        </div>
      </div>
      <p className="mt-3 text-sm text-muted">
        Taxas {brl(taxas)} + arrancada {brl(arrancada)}. A arrancada entra uma vez em cada dia.
      </p>

      <h2 className="mt-6 text-sm font-semibold tracking-wide text-muted">
        {periodo === "dia" ? "DO DIA" : periodo === "mes" ? "DO MÊS" : "DO ANO"}
      </h2>
      <div className="mt-2 flex gap-2">
        {([
          ["tudo", "Tudo"],
          ["corridas", "Corridas"],
          ["comandas", "Comandas"],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setVisualizacao(id)}
            className={cn(
              "h-10 flex-1 rounded-full px-2 text-sm font-semibold",
              visualizacao === id ? "bg-paper text-ink" : "bg-raised text-muted",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {visualizacao !== "comandas" ? (
        <>
          <div className="mt-2 h-48 rounded-2xl border border-line bg-raised p-2">
            <KmChart rows={rows} />
          </div>
          <h3 className="mt-4 text-sm font-semibold text-muted">CORRIDAS REGISTRADAS ({saidas.length})</h3>
          <ul className="mt-2 space-y-2">
            {saidas.length === 0 ? (
              <li className="rounded-2xl border border-dashed border-line px-3 py-6 text-sm text-muted">
                Nenhuma corrida neste período.
              </li>
            ) : (
              saidas.map((item) => (
                <li key={item.id} className="rounded-2xl border border-line px-3 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-medium">
                        {new Date(item.startedAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })} ·{" "}
                        {clock(item.startedAt)}
                        {item.status === "ativa" ? " · aberta" : ""}
                      </p>
                      <p className="text-sm text-muted">
                        {brl(taxasDaCorrida(item, comandas))} · {item.feitas.length}{" "}
                        {item.feitas.length === 1 ? "entrega" : "entregas"}
                        {item.endedAt ? ` · ${duration(item.endedAt - item.startedAt)}` : ""}
                      </p>
                    </div>
                    <p className="font-mono text-sm">{kmLabel(item.km)}</p>
                  </div>
                  {confirmId === item.id ? (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => setConfirmId(null)} className="h-10 rounded-full border border-line text-sm">
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          useDelivery.getState().apagarCorrida(item.id);
                          setConfirmId(null);
                        }}
                        className="h-10 rounded-full bg-danger text-sm font-semibold text-ink"
                      >
                        Apagar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmId(item.id)}
                      disabled={item.id === ativaId}
                      className="mt-2 text-sm text-danger disabled:text-muted"
                    >
                      {item.id === ativaId ? "Encerre a corrida antes de apagar" : "Apagar rota"}
                    </button>
                  )}
                </li>
              ))
            )}
          </ul>
        </>
      ) : null}
      {visualizacao !== "corridas" ? (
        <>
          <h3 className="mt-5 text-sm font-semibold text-muted">COMANDAS DO PERÍODO ({comandasDoPeriodo.length})</h3>
          <ul className="mt-2 space-y-2">
            {comandasDoPeriodo.length === 0 ? (
              <li className="rounded-2xl border border-dashed border-line px-3 py-6 text-sm text-muted">
                Nenhuma comanda registrada neste período.
              </li>
            ) : (
              comandasDoPeriodo.map((item) => {
                const when = item.deliveredAt ?? item.createdAt;
                return (
                  <li key={item.id} className="rounded-2xl border border-line px-3 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium">
                          {new Date(when).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })} · {clock(when)}
                        </p>
                        <p className="mt-1 truncate text-sm text-muted">
                          {item.cliente || item.numero}
                          {item.quantidade && item.quantidade > 1 ? ` · ${item.quantidade} entregas` : ""}
                        </p>
                        <p className="mt-1 text-xs text-muted">
                          {item.endereco && item.endereco !== "Sem endereço" ? item.endereco : "Sem endereço informado"}
                        </p>
                      </div>
                      <p className="shrink-0 font-mono text-sm">{brl(item.valor)}</p>
                    </div>
                    <p className="mt-2 text-xs text-muted">{item.numero} · {item.status === "entregue" ? "Entregue" : item.status}</p>
                  </li>
                );
              })
            )}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function bars(periodo: Periodo, cursor: Date, saidas: Corrida[]) {
  if (periodo === "dia") {
    return saidas
      .slice()
      .reverse()
      .map((item) => ({ nome: clock(item.startedAt), km: Number(item.km.toFixed(2)) }));
  }
  if (periodo === "mes") {
    const days = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    return Array.from({ length: days }, (_, index) => {
      const day = index + 1;
      const km = saidas
        .filter((item) => new Date(item.startedAt).getDate() === day)
        .reduce((sum, item) => sum + item.km, 0);
      return { nome: String(day), km: Number(km.toFixed(2)) };
    }).filter((item) => item.km > 0);
  }
  return Array.from({ length: 12 }, (_, month) => {
    const km = saidas
      .filter((item) => new Date(item.startedAt).getMonth() === month)
      .reduce((sum, item) => sum + item.km, 0);
    const nome = new Date(cursor.getFullYear(), month, 1).toLocaleDateString("pt-BR", { month: "short" });
    return { nome, km: Number(km.toFixed(2)) };
  }).filter((item) => item.km > 0);
}

function taxasDaCorrida(corrida: { feitas: string[] }, comandas: Comanda[]) {
  return corrida.feitas.reduce((sum, id) => sum + (comandas.find((item) => item.id === id)?.valor ?? 0), 0);
}

function KmChart({ rows }: { rows: { nome: string; km: number }[] }) {
  const [charts, setCharts] = useState<typeof import("recharts") | null>(null);
  useEffect(() => {
    void import("recharts").then(setCharts);
  }, []);
  if (!rows.length) return null;
  if (!charts) return <div className="h-full animate-pulse rounded-xl bg-surface" />;
  const { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } = charts;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} barSize={18}>
        <CartesianGrid vertical={false} stroke="var(--color-line)" />
        <XAxis dataKey="nome" tick={{ fill: "var(--color-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis hide />
        <Tooltip
          cursor={{ fill: "transparent" }}
          contentStyle={{
            background: "var(--color-ink)",
            border: "1px solid var(--color-line)",
            borderRadius: 12,
            color: "var(--color-paper)",
          }}
          formatter={(value) => [kmLabel(Number(value)), "km"]}
        />
        <Bar dataKey="km" fill="var(--color-signal)" radius={6} />
      </BarChart>
    </ResponsiveContainer>
  );
}
