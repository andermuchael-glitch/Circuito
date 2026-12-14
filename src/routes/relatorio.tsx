import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";

type Snapshot = {
  versao: number;
  geradoEm: number;
  inicio: number;
  fim: number;
  periodo: string;
  comandas: Array<{ numero: string; data: number; valor: number; quantidade: number }>;
  dias: Array<{ data: string; taxas: number; entregas: number; comandas: number }>;
  arrancadas: Array<{ data: string; valor: number }>;
};

export const Route = createFileRoute("/relatorio")({ component: PublicReport });

function money(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function date(value: number | string) {
  return new Date(value).toLocaleDateString("pt-BR");
}

function PublicReport() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const encoded = new URLSearchParams(window.location.search).get("d");
        if (!encoded) return;
        let parsed: Snapshot;
        if (encoded.startsWith("gz.")) {
          const binary = atob(encoded.slice(3));
          const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
          const decompressed = await new Response(
            new Blob([bytes.buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream("gzip")),
          ).text();
          parsed = JSON.parse(decompressed) as Snapshot;
        } else {
          // Compatibilidade com links antigos que usavam JSON em base64.
          parsed = JSON.parse(decodeURIComponent(escape(atob(encoded)))) as Snapshot;
        }
        if (parsed.versao !== 1 || !Array.isArray(parsed.comandas) || !Array.isArray(parsed.dias) || !Array.isArray(parsed.arrancadas)) return;
        if (!Number.isFinite(parsed.inicio) || !Number.isFinite(parsed.fim) || parsed.fim <= parsed.inicio) return;
        if (parsed.comandas.length > 5000 || parsed.dias.length > 370) return;
        if (!cancelled) setSnapshot(parsed);
      } catch {
        // Link inválido, incompleto ou não suportado.
      } finally {
        if (!cancelled) setLoaded(true);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, []);

  if (!loaded) return <main className="min-h-dvh bg-[#07110c] px-4 py-12 text-white"><p className="text-center text-white/60">Carregando relatório...</p></main>;
  if (!snapshot) return <main className="min-h-dvh bg-[#07110c] px-4 py-12 text-white"><section className="mx-auto max-w-xl rounded-3xl border border-white/10 bg-[#101c16] p-6 text-center"><h1 className="text-2xl font-bold">Relatório indisponível</h1><p className="mt-3 text-sm text-white/65">O link está incompleto ou não contém um relatório válido. Peça um novo link a quem compartilhou.</p></section></main>;

  const taxas = snapshot.comandas.reduce((sum, item) => sum + item.valor, 0);
  const quantidade = snapshot.comandas.reduce((sum, item) => sum + item.quantidade, 0);
  const arrancada = snapshot.arrancadas.reduce((sum, item) => sum + item.valor, 0);
  const total = taxas + arrancada;

  return <main className="min-h-dvh bg-[#07110c] px-4 py-6 text-white">
    <div className="mx-auto max-w-2xl">
      <header className="mb-6 flex items-center justify-between"><div><p className="text-xs tracking-[0.25em] text-[#b8f36b]">ROUTE377</p><h1 className="mt-1 text-2xl font-bold">Relatório de entregas</h1></div><span className="rounded-full border border-white/15 px-3 py-1 text-xs text-white/65">Somente leitura</span></header>
      <section className="rounded-3xl border border-[#b8f36b]/25 bg-[#101c16] p-5">
        <p className="text-sm text-white/60">{snapshot.periodo} · {date(snapshot.inicio)} a {date(snapshot.fim - 1)}</p>
        <p className="mt-2 text-xs text-white/55">Total do período</p><p className="mt-1 text-4xl font-bold text-[#b8f36b]">{money(total)}</p>
        <div className="mt-4 grid grid-cols-2 gap-3"><Metric label="Taxas" value={money(taxas)} /><Metric label="Arrancada" value={money(arrancada)} /><Metric label="Entregas" value={String(quantidade)} /><Metric label="Comandas lançadas" value={String(snapshot.comandas.length)} /></div>
      </section>
      <section className="mt-5"><h2 className="mb-3 text-sm font-semibold tracking-wider text-white/60">RESUMO POR DIA</h2>
        {snapshot.dias.length ? <div className="space-y-2">{snapshot.dias.slice().sort((a,b)=>a.data.localeCompare(b.data)).map(day=><div key={day.data} className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#101c16] p-3"><div><p className="font-medium">{date(day.data + "T12:00:00")}</p><p className="mt-1 text-xs text-white/55">{day.entregas} entregas · {day.comandas} lançamentos</p></div><p className="font-semibold">{money(day.taxas + (snapshot.arrancadas.find(x=>x.data===day.data)?.valor ?? 0))}</p></div>)}</div> : <p className="rounded-2xl border border-white/10 p-4 text-sm text-white/55">Nenhuma entrega no período.</p>}
      </section>
      <section className="mt-5"><h2 className="mb-3 text-sm font-semibold tracking-wider text-white/60">COMANDAS</h2>
        {snapshot.comandas.length ? <div className="space-y-2">{snapshot.comandas.slice().sort((a,b)=>a.data-b.data).map((item,index)=><div key={item.numero + index} className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#101c16] p-3"><div><p className="font-medium">{item.numero}</p><p className="mt-1 text-xs text-white/55">{date(item.data)} · {item.quantidade} {item.quantidade===1?"entrega":"entregas"}</p></div><p className="font-semibold">{money(item.valor)}</p></div>)}</div> : <p className="rounded-2xl border border-white/10 p-4 text-sm text-white/55">Nenhuma comanda neste período.</p>}
      </section>
      <footer className="mt-6 text-center text-xs text-white/40">Gerado em {new Date(snapshot.geradoEm).toLocaleString("pt-BR")}. Este relatório é uma cópia dos dados no momento do compartilhamento e não mostra endereços, telefones ou localização.</footer>
    </div>
  </main>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl bg-white/5 p-3"><p className="text-xs text-white/50">{label}</p><p className="mt-1 text-lg font-semibold">{value}</p></div>;
}
