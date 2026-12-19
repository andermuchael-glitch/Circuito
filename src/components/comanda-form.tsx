import { useEffect, useState, type FormEvent } from "react";
import { Loader2, MapPin, X } from "lucide-react";
import { PrimaryButton } from "@/components/bits";
import { useDelivery } from "@/lib/delivery-store";
import { parseMoney } from "@/lib/format";
import { addressWithNumber, rememberAddressPin, searchNominatim } from "@/lib/places";

function diaHoje() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function ComandaForm() {
  const draft = useDelivery((state) => state.draft);
  const near = useDelivery((state) => state.gaze ?? state.base);
  const bairros = useDelivery((state) => state.bairros ?? []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const [searchFinished, setSearchFinished] = useState(false);
  const [lote, setLote] = useState(false);
  const [quantidade, setQuantidade] = useState("10");
  const [arrancada, setArrancada] = useState("60");
  const [dia, setDia] = useState(() => {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${now.getFullYear()}-${month}-${day}`;
  });
  const [hits, setHits] = useState<{ label: string; lat: number; lng: number }[]>([]);

  const endereco = draft?.endereco ?? "";
  const pinned = draft?.lat != null && draft?.lng != null;

  useEffect(() => {
    if (pinned && draft?.lat != null && draft.lng != null && endereco.trim()) {
      rememberAddressPin(endereco, { lat: draft.lat, lng: draft.lng });
    }
  }, [pinned, endereco, draft?.lat, draft?.lng]);

  useEffect(() => {
    const query = endereco.trim();
    if (query.length < 3 || pinned) {
      setHits([]);
      setSearchingAddress(false);
      setSearchFinished(false);
      return;
    }
    let cancel = false;
    setSearchingAddress(true);
    setSearchFinished(false);
    const timer = window.setTimeout(() => {
      void searchNominatim(query, near)
        .then((found) => {
          if (cancel) return;
          setHits(found);
          setSearchFinished(true);
        })
        .catch(() => {
          if (cancel) return;
          setHits([]);
          setSearchFinished(true);
        })
        .finally(() => {
          if (!cancel) setSearchingAddress(false);
        });
    }, 500);
    return () => {
      cancel = true;
      window.clearTimeout(timer);
    };
  }, [endereco, pinned, near]);

  if (!draft || draft.picking) return null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const current = useDelivery.getState().draft;
    if (!current) return;
    if (!lote && !current.cliente.trim()) {
      setError("Informe a comanda.");
      return;
    }
    const taxa = parseMoney(current.valor);
    if (!Number.isFinite(taxa) || taxa < 0) {
      setError(lote ? "Informe o total das taxas." : "Informe a taxa.");
      return;
    }
    const arrancadaValor = arrancada.trim() === "" ? 60 : parseMoney(arrancada);
    if (!Number.isFinite(arrancadaValor) || arrancadaValor < 0) {
      setError("Informe a arrancada. Use 0 se não tiver.");
      return;
    }
    if (lote) {
      const qtdDia = Math.round(Number(quantidade.replace(",", ".")));
      if (!Number.isFinite(qtdDia) || qtdDia < 2) {
        setError("Informe a quantidade, no mínimo 2.");
        return;
      }
      setError("");
      useDelivery.getState().saveDraft({
        valor: taxa,
        dia,
        comEndereco: false,
        bairro: current.bairro,
        quantidade: qtdDia,
        arrancada: arrancadaValor,
      });
      return;
    }
    const comEndereco = current.endereco.trim().length >= 3;
    if (!comEndereco) {
      setError("");
      useDelivery.getState().saveDraft({ valor: taxa, dia, comEndereco: false, bairro: current.bairro, arrancada: arrancadaValor });
      return;
    }
    let lat = current.lat;
    let lng = current.lng;
    let enderecoFinal = current.endereco.trim();
    if (lat == null || lng == null) {
      setBusy(true);
      try {
        const found = hits.length ? hits : await searchNominatim(enderecoFinal, near);
        if (!found.length) {
          setError("Endereço não encontrado. Confira o nome da rua, número e bairro.");
          setBusy(false);
          return;
        }
        if (found.length > 1) {
          setHits(found);
          setError("Encontrei mais de um local. Escolha o endereço correto na lista antes de salvar.");
          setBusy(false);
          return;
        }
        const first = found[0];
        lat = first.lat;
        lng = first.lng;
        enderecoFinal = addressWithNumber(current.endereco, first.label);
      } catch {
        setError("Não foi possível localizar esse endereço. Confira os dados e tente novamente.");
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    setError("");
    useDelivery.getState().patchDraft({ endereco: enderecoFinal, lat, lng });
    useDelivery.getState().saveDraft({ valor: taxa, dia, comEndereco: true, bairro: current.bairro, arrancada: arrancadaValor });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/80 md:items-center">
      <form
        onSubmit={submit}
        className="scroll max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-line bg-surface p-4 md:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl leading-none tracking-wide">NOVA COMANDA</h2>
            <p className="mt-1 text-sm text-muted">
              {lote ? "Lance várias de uma vez. A arrancada entra uma vez no dia." : "Uma comanda, ou várias do mesmo dia."}
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => useDelivery.getState().closeDraft()}
            className="grid h-11 w-11 place-items-center rounded-full border border-line"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <label className="mt-4 block text-sm font-medium">
          Dia
          <input
            type="date"
            value={dia}
            max={diaHoje()}
            onChange={(event) => setDia(event.target.value)}
            className="mt-1 h-12 w-full rounded-2xl border border-line bg-ink px-3 text-base outline-none"
          />
        </label>

        <button
          type="button"
          onClick={() => setLote((value) => !value)}
          className="mt-4 flex h-12 w-full items-center justify-between rounded-2xl border border-line bg-ink px-3 text-sm font-medium"
        >
          Várias de uma vez
          <span className={lote ? "text-go" : "text-muted"}>{lote ? "Sim" : "Não"}</span>
        </button>

        {lote ? (
          <label className="mt-3 block text-sm font-medium">
            Quantidade
            <input
              value={quantidade}
              onChange={(event) => setQuantidade(event.target.value)}
              className="mt-1 h-12 w-full rounded-2xl border border-line bg-ink px-3 font-mono text-base outline-none"
              inputMode="numeric"
              placeholder="10"
            />
          </label>
        ) : (
          <label className="mt-3 block text-sm font-medium">
            Comanda
            <input
              value={draft.cliente}
              onChange={(event) => useDelivery.getState().patchDraft({ cliente: event.target.value })}
              className="mt-1 h-12 w-full rounded-2xl border border-line bg-ink px-3 text-base outline-none"
              placeholder="Número ou nome"
              autoFocus
            />
          </label>
        )}

        <label className="mt-3 block text-sm font-medium">
          Bairro
          <input
            list="route377-bairros-cadastrados"
            value={draft.bairro}
            onChange={(event) => useDelivery.getState().patchDraft({ bairro: event.target.value })}
            className="mt-1 h-12 w-full rounded-2xl border border-line bg-ink px-3 text-base outline-none"
            placeholder="Digite ou selecione o bairro"
            autoComplete="off"
          />
          <datalist id="route377-bairros-cadastrados">
            {bairros.map((item) => <option key={item} value={item} />)}
          </datalist>
          <span className="mt-1 block text-xs text-muted">Bairros novos ficam salvos automaticamente.</span>
        </label>

        {!lote ? (
          <>
            <label className="mt-3 block text-sm font-medium">
              Endereço
              <input
                value={draft.endereco}
                onChange={(event) => {
                  setHits([]);
                  useDelivery.getState().patchDraft({ endereco: event.target.value, lat: null, lng: null });
                }}
                className="mt-1 h-12 w-full rounded-2xl border border-line bg-ink px-3 text-base outline-none"
                placeholder="Rua, número, bairro"
                autoComplete="off"
              />
            </label>

            {hits.length > 0 && !pinned ? (
              <ul className="mt-2 overflow-hidden rounded-2xl border border-line">
                {hits.map((item) => (
                  <li key={`${item.lat}-${item.lng}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setHits([]);
                        rememberAddressPin(draft.endereco, { lat: item.lat, lng: item.lng }, item.label);
                        useDelivery.getState().patchDraft({
                          endereco: addressWithNumber(draft.endereco, item.label),
                          lat: item.lat,
                          lng: item.lng,
                        });
                      }}
                      className="flex w-full items-start gap-2 px-3 py-3 text-left text-sm hover:bg-raised"
                    >
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-signal" />
                      <span>{item.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {pinned ? (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-go">Endereço localizado e coordenadas prontas para a rota.</p>
                <button type="button" onClick={() => useDelivery.getState().startPick()} className="rounded-xl border border-line px-3 py-2 text-xs font-semibold text-paper">
                  Ajustar ponto no mapa
                </button>
              </div>
            ) : searchingAddress ? (
              <p className="mt-2 text-xs text-muted">Pesquisando endereços próximos…</p>
            ) : searchFinished && hits.length === 0 ? (
              <p className="mt-2 text-xs text-danger">Nenhum resultado encontrado. Acrescente bairro e cidade, por exemplo: Rua 901, 130, Balneário Camboriú.</p>
            ) : hits.length > 0 ? (
              <p className="mt-2 text-xs text-muted">Selecione o endereço correto para posicionar o marcador no mapa.</p>
            ) : null}
          </>
        ) : null}

        <label className="mt-3 block text-sm font-medium">
          {lote ? "Total das taxas" : "Taxa"}
          <input
            value={draft.valor}
            onChange={(event) => useDelivery.getState().patchDraft({ valor: event.target.value })}
            className="mt-1 h-12 w-full rounded-2xl border border-line bg-ink px-3 font-mono text-base outline-none"
            placeholder="0,00"
            inputMode="decimal"
          />
        </label>

        <label className="mt-3 block text-sm font-medium">
          Arrancada do dia
          <input
            value={arrancada}
            onChange={(event) => setArrancada(event.target.value)}
            className="mt-1 h-12 w-full rounded-2xl border border-line bg-ink px-3 font-mono text-base outline-none"
            placeholder="60,00"
            inputMode="decimal"
          />
        </label>
        <p className="mt-1 text-xs text-muted">Padrão R$ 60. Soma uma vez com as taxas desse dia, não em cada comanda.</p>

        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}

        <div className="mt-4">
          <PrimaryButton type="submit" disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {lote ? "Lançar o dia" : "Salvar"}
          </PrimaryButton>
        </div>
      </form>
    </div>
  );
}
