"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpIcon, Trash2, Sparkles, FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "chembot:history";
const MAX_HISTORY_TURNS = 10;

const SUGGESTED = [
  "What is chemistry?",
  "List the branches of chemistry",
  "Difference between physical and chemical changes",
  "Explain separation techniques",
  "Why is chemistry important in nursing?",
];

const BOT_INTRO = {
  role: "bot",
  text: "Hi! I'm ChemBot, your chemistry study companion for nursing. Ask me about elements, reactions, separation techniques, body chemistry — anything from your course material.",
};

export default function ChemBotChat() {
  const [messages, setMessages] = useState([BOT_INTRO]);
  const [hydrated, setHydrated] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const messagesRef = useRef(null);
  const textareaRef = useRef(null);

  // Hydrate from localStorage on mount.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages([BOT_INTRO, ...parsed]);
        }
      }
    } catch {
      // Corrupt JSON or storage unavailable.
    }
    setHydrated(true);
  }, []);

  // Persist real (non-intro) messages whenever they change, after hydration.
  useEffect(() => {
    if (!hydrated) return;
    const real = messages.slice(1); // drop intro bubble
    try {
      if (real.length === 0) {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(real));
      }
    } catch {
      // Quota exceeded or storage disabled.
    }
  }, [messages, hydrated]);

  // Auto-scroll on new messages.
  useEffect(() => {
    if (!messagesRef.current) return;
    messagesRef.current.scrollTo({
      top: messagesRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages]);

  const adjustHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "44px";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  };

  const sendMessage = async (text) => {
    const trimmed = (text ?? input).trim();
    if (!trimmed || loading) return;

    // Send recent history so the bot has context.
    const recentHistory = messages.slice(1).slice(-MAX_HISTORY_TURNS);

    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "44px";
      textareaRef.current.focus();
    }
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed, history: recentHistory }),
      });
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        { role: "bot", text: data.reply ?? "I couldn't get a response. Try again." },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "bot", text: "Something went wrong. Please try again." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const requestClear = () => setShowConfirm(true);

  const confirmClear = () => {
    setMessages([BOT_INTRO]);
    setInput("");
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setShowConfirm(false);
    if (textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.style.height = "44px";
    }
  };

  return (
    <div className="relative min-h-screen w-full bg-neutral-950 text-neutral-100 flex flex-col items-center">
      <div className="w-full max-w-3xl flex flex-col h-screen">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/5 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-emerald-500/10 border border-emerald-400/30 flex items-center justify-center">
              <FlaskConical className="w-4 h-4 text-emerald-300" />
            </div>
            <div>
              <p className="text-sm font-semibold text-neutral-100">ChemBot</p>
              <span className="flex items-center gap-1 text-xs text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block animate-pulse" />
                Online · Chemistry tutor for nursing
              </span>
            </div>
          </div>
          <button
            onClick={requestClear}
            disabled={messages.length <= 1}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-colors",
              messages.length <= 1
                ? "text-neutral-700 cursor-not-allowed"
                : "text-neutral-400 hover:text-red-300 hover:bg-red-500/10"
            )}
            title="Clear memory"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear memory
          </button>
        </div>

        <div ref={messagesRef} className="flex-1 overflow-y-auto px-4 py-5 space-y-4">
          {messages.map((msg, i) =>
            msg.role === "bot" ? (
              <BotBubble key={i} text={msg.text} />
            ) : (
              <UserBubble key={i} text={msg.text} />
            )
          )}

          {loading && (
            <BotBubble
              text={
                <span className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-bounce [animation-delay:0ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-bounce [animation-delay:150ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-bounce [animation-delay:300ms]" />
                </span>
              }
            />
          )}
        </div>

        {messages.length <= 1 && (
          <div className="px-4 pb-3 flex gap-2 flex-wrap shrink-0">
            {SUGGESTED.map((q) => (
              <button
                key={q}
                onClick={() => sendMessage(q)}
                className="text-xs px-3 py-1.5 rounded-full border border-white/10 bg-white/5 text-neutral-400 hover:text-neutral-100 hover:border-emerald-400/40 hover:bg-white/10 transition-all"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        <div className="px-4 pb-5 pt-2 shrink-0">
          <div className="relative flex items-end gap-2 bg-neutral-900 border border-white/10 rounded-2xl px-4 py-3 focus-within:border-emerald-400/40 transition-colors">
            <Sparkles className="w-4 h-4 text-emerald-300/70 mb-1 shrink-0" />
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                adjustHeight();
              }}
              onKeyDown={handleKeyDown}
              placeholder="Ask a chemistry question…"
              rows={1}
              className="flex-1 bg-transparent resize-none outline-none text-sm text-neutral-100 placeholder:text-neutral-600 min-h-[44px] max-h-[160px] leading-relaxed"
              style={{ height: "44px", overflow: "hidden" }}
            />
            <button
              onClick={() => sendMessage()}
              disabled={!input.trim() || loading}
              className={cn(
                "mb-0.5 p-2 rounded-xl transition-all shrink-0",
                input.trim()
                  ? "bg-emerald-400 text-black hover:bg-emerald-300"
                  : "bg-neutral-800 text-neutral-600 cursor-not-allowed"
              )}
            >
              <ArrowUpIcon className="w-4 h-4" />
            </button>
          </div>
          <p className="text-center text-[10px] text-neutral-700 mt-2">
            ChemBot may make mistakes. Always cross-check with your textbook and instructor.
          </p>
        </div>
      </div>

      {showConfirm && (
        <ConfirmDialog
          onCancel={() => setShowConfirm(false)}
          onConfirm={confirmClear}
        />
      )}
    </div>
  );
}

function ConfirmDialog({ onCancel, onConfirm }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-neutral-900 p-6 shadow-2xl">
        <h2 className="text-base font-semibold text-neutral-100">Clear memory?</h2>
        <p className="mt-2 text-sm text-neutral-400 leading-relaxed">
          This will permanently delete this conversation from this device. ChemBot will start fresh and won&apos;t remember anything you&apos;ve discussed.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-3 py-1.5 rounded-lg text-sm text-neutral-300 hover:text-neutral-100 hover:bg-white/5 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="px-3 py-1.5 rounded-lg text-sm bg-red-500/90 hover:bg-red-500 text-white transition-colors"
          >
            Clear
          </button>
        </div>
      </div>
    </div>
  );
}

function BotBubble({ text }) {
  return (
    <div className="flex items-start gap-3 max-w-[85%]">
      <div className="w-7 h-7 rounded-full bg-emerald-500/10 border border-emerald-400/30 flex items-center justify-center shrink-0 mt-0.5">
        <FlaskConical className="w-3.5 h-3.5 text-emerald-300" />
      </div>
      <div className="bg-neutral-900 border border-white/5 rounded-2xl rounded-tl-sm px-4 py-3 text-sm text-neutral-100 leading-relaxed whitespace-pre-wrap">
        {text}
      </div>
    </div>
  );
}

function UserBubble({ text }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[75%] bg-emerald-400/10 border border-emerald-400/20 rounded-2xl rounded-tr-sm px-4 py-3 text-sm text-neutral-100 leading-relaxed whitespace-pre-wrap">
        {text}
      </div>
    </div>
  );
}
