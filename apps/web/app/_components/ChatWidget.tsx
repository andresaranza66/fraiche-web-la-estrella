"use client";

import Link from "next/link";
import { useAction } from "convex/react";
import { MessageCircle, Send, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { buildWhatsAppUrl } from "../../lib/whatsapp";
import { api } from "../convex/api";

type Perfume = { name: string; slug: string };
type Message = { role: "user" | "assistant"; content: string; perfumes?: Perfume[] };

// Must match MAX_USER_MESSAGES in convex/agent/chat.ts (the server enforces it; this just avoids a wasted call).
const MAX_USER_MESSAGES = 20;
const MAX_CHARS = 500;
const VISITOR_KEY = "fraiche-chat-visitor";

const GREETING =
  "¡Hola! Soy tu asesor de fragancias de Fraiche. Cuéntame qué aromas te gustan y te recomiendo algo de nuestro catálogo.";

const SUGGESTIONS = [
  "Busco algo dulce para salir de noche",
  "Algo parecido a Sauvage de Dior",
  "Un perfume fresco para el diario",
];

const LIMIT_TEXT = {
  conversation: "Llegamos al límite de esta conversación.",
  visitor: "Hoy hablamos bastante. Vuelve mañana o sigue con nosotros por WhatsApp.",
  busy: "Estamos recibiendo muchas consultas ahora mismo. Escríbenos por WhatsApp y te ayudamos.",
} as const;

type LimitReason = keyof typeof LIMIT_TEXT;

// Browsers can block localStorage; the chat should still work.
function getVisitorId() {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

export default function ChatWidget() {
  const sendToAgent = useAction(api.agent.chat.send);

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [limit, setLimit] = useState<LimitReason | null>(null);
  const [problem, setProblem] = useState(false);

  const visitorIdRef = useRef<string>("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    visitorIdRef.current = getVisitorId();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading, limit, open]);

  const userCount = messages.filter((m) => m.role === "user").length;
  const blocked = limit !== null || userCount >= MAX_USER_MESSAGES;
  const activeLimit: LimitReason | null = limit ?? (blocked ? "conversation" : null);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading || blocked) return;

    const next: Message[] = [...messages, { role: "user", content: trimmed }];
    setMessages(next);
    setInput("");
    setProblem(false);
    setLoading(true);

    try {
      const res = await sendToAgent({
        visitorId: visitorIdRef.current || getVisitorId(),
        // Only role + content go to the server (not our perfume links).
        messages: next.map(({ role, content }) => ({ role, content })),
      });

      if (res.status === "ok") {
        setMessages([...next, { role: "assistant", content: res.reply, perfumes: res.perfumes }]);
      } else if (res.status === "limited") {
        setMessages(messages); // the message was never answered: take it back
        setInput(trimmed);
        setLimit(res.reason);
      } else {
        throw new Error(res.status);
      }
    } catch {
      // Let the customer retry without retyping.
      setMessages(messages);
      setInput(trimmed);
      setProblem(true);
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  function newConversation() {
    setMessages([]);
    setLimit(null);
    setProblem(false);
    setInput("");
  }

  const whatsappUrl = buildWhatsAppUrl("Hola! Quiero asesoría para elegir un perfume.");

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open ? (
        <section
          role="dialog"
          aria-label="Asesor de fragancias"
          className="flex h-[min(34rem,calc(100dvh-7.5rem))] w-[min(23.5rem,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl border border-[color:var(--color-neutral-200)] bg-white shadow-2xl"
        >
          <header className="flex items-center justify-between bg-[color:var(--color-primary-700)] px-5 py-4 text-white">
            <div>
              <div className="text-xl font-bold leading-tight font-[family-name:var(--font-headline)]">
                Asesor de fragancias
              </div>
              <div className="mt-0.5 text-sm text-white/95">Te ayudo a elegir tu perfume</div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="cursor-pointer rounded-lg p-2 transition hover:bg-white/15"
              aria-label="Cerrar chat"
            >
              <X size={18} />
            </button>
          </header>

          <div
            role="log"
            aria-live="polite"
            className="flex flex-1 flex-col gap-3 overflow-y-auto bg-[color:var(--color-neutral-50)] p-4"
          >
            <div className="max-w-[85%] self-start whitespace-pre-wrap rounded-2xl rounded-bl-sm border border-[color:var(--color-neutral-200)] bg-white px-3.5 py-2.5 text-sm text-[color:var(--color-neutral-900)]">
              {GREETING}
            </div>

            {messages.length === 0 ? (
              <div className="flex flex-col items-start gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void send(s)}
                    className="cursor-pointer rounded-full border border-[color:var(--color-primary-400)] bg-white px-3 py-1.5 text-left text-xs text-[color:var(--color-primary-800)] transition hover:bg-[color:var(--color-primary-200)]"
                  >
                    {s}
                  </button>
                ))}
              </div>
            ) : null}

            {messages.map((m, i) => (
              <div
                key={i}
                className={`flex max-w-[85%] flex-col gap-2 ${m.role === "user" ? "self-end" : "self-start"}`}
              >
                <div
                  className={`whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm ${
                    m.role === "user"
                      ? "rounded-br-sm bg-[color:var(--color-primary-700)] text-white"
                      : "rounded-bl-sm border border-[color:var(--color-neutral-200)] bg-white text-[color:var(--color-neutral-900)]"
                  }`}
                >
                  {m.content.replaceAll("**", "")}
                </div>

                {m.perfumes && m.perfumes.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {m.perfumes.map((p) => (
                      <Link
                        key={p.slug}
                        href={`/catalogos/${p.slug}`}
                        onClick={() => setOpen(false)}
                        className="rounded-full bg-[color:var(--color-primary-250)] px-3 py-1 text-xs font-semibold text-[color:var(--color-primary-900)] transition hover:bg-[color:var(--color-primary-300)]"
                      >
                        Ver {p.name.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase())}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}

            {loading ? (
              <div className="self-start rounded-2xl rounded-bl-sm border border-[color:var(--color-neutral-200)] bg-white px-3.5 py-2.5 text-sm text-[color:var(--color-neutral-600)]">
                Escribiendo…
              </div>
            ) : null}

            {problem ? (
              <div className="rounded-xl border border-[color:var(--color-secondary-300)] bg-[color:var(--color-secondary-100)] p-3 text-xs text-[color:var(--color-secondary-900)]">
                Algo falló. Intenta de nuevo, o escríbenos por{" "}
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                  WhatsApp
                </a>
                .
              </div>
            ) : null}

            {activeLimit ? (
              <div className="rounded-xl border border-[color:var(--color-neutral-200)] bg-white p-3 text-xs text-[color:var(--color-neutral-700)]">
                <p>{LIMIT_TEXT[activeLimit]}</p>
                <div className="mt-2 flex gap-2">
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg bg-[color:var(--color-primary-700)] px-3 py-1.5 font-semibold text-white"
                  >
                    WhatsApp
                  </a>
                  {activeLimit === "conversation" ? (
                    <button
                      type="button"
                      onClick={newConversation}
                      className="cursor-pointer rounded-lg border border-[color:var(--color-neutral-200)] px-3 py-1.5 font-semibold text-[color:var(--color-neutral-900)]"
                    >
                      Nueva conversación
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={onSubmit}
            className="flex items-center gap-2 border-t border-[color:var(--color-neutral-200)] bg-white p-3"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={MAX_CHARS}
              disabled={blocked}
              placeholder={blocked ? "Chat no disponible" : "Escribe tu mensaje…"}
              aria-label="Tu mensaje"
              className="min-w-0 flex-1 rounded-xl border border-[color:var(--color-neutral-200)] px-3 py-2 text-base text-[color:var(--color-neutral-900)] outline-none focus:border-[color:var(--color-primary-600)] disabled:bg-[color:var(--color-neutral-50)]"
            />
            <button
              type="submit"
              disabled={blocked || loading || !input.trim()}
              aria-label="Enviar mensaje"
              className="cursor-pointer rounded-xl bg-[color:var(--color-primary-700)] p-2.5 text-white transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send size={18} />
            </button>
          </form>
        </section>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={open ? "Cerrar chat" : "Abrir chat con el asesor de fragancias"}
        className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-[color:var(--color-primary-700)] text-white shadow-md transition hover:scale-105 hover:bg-[color:var(--color-primary-800)] hover:cursor-pointer"
      >
        {open ? <X size={24} /> : <MessageCircle size={24} />}
      </button>
    </div>
  );
}
