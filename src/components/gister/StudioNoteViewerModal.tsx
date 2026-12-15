'use client';

import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
  Volume2,
  Square,
  X,
} from 'lucide-react';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';

export interface StudioNoteItem {
  id: string;
  title: string;
  note_type: string;
  content: string;
  structured_data?: Record<string, unknown> | null;
  output_language?: string;
  created_at?: string;
}

interface StudioNoteViewerModalProps {
  note: StudioNoteItem | null;
  onClose: () => void;
  onExportWord: (note: StudioNoteItem) => void;
}

export function StudioNoteViewerModal({
  note,
  onClose,
  onExportWord,
}: StudioNoteViewerModalProps) {
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    setQuizAnswers({});
    setCardIndex(0);
    setCardFlipped(false);
    setSlideIndex(0);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
    }
  }, [note?.id]);

  if (!note) return null;

  const data = (note.structured_data || {}) as Record<string, unknown>;
  const tool = String(data.tool || note.note_type || '');

  function handleSpeakText(text: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang =
      note?.output_language === 'ar' ? 'ar-SA' : note?.output_language === 'ml' ? 'ml-IN' : 'en-US';
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  }

  const quizItems = Array.isArray(data.items)
    ? (data.items as Array<{
        question: string;
        options: string[];
        correctIndex: number;
        explanation?: string;
      }>)
    : [];

  const flashcards = Array.isArray(data.cards)
    ? (data.cards as Array<{ front: string; back: string }>)
    : [];

  const slides = Array.isArray(data.slides)
    ? (data.slides as Array<{ title: string; bullets: string[]; narration?: string }>)
    : [];

  const dialogue = Array.isArray(data.dialogue)
    ? (data.dialogue as Array<{ speaker: string; text: string }>)
    : [];

  const branches = Array.isArray(data.branches)
    ? (data.branches as Array<{ title: string; nodes: string[] }>)
    : [];

  const events = Array.isArray(data.events)
    ? (data.events as Array<{ step: string; title: string; detail: string }>)
    : [];

  const panels = Array.isArray(data.panels)
    ? (data.panels as Array<{ scene: string; teacher: string; student: string }>)
    : [];

  const stats = Array.isArray(data.stats)
    ? (data.stats as Array<{ label: string; value: string }>)
    : [];
  const infoSections = Array.isArray(data.sections)
    ? (data.sections as Array<{ title: string; points: string[] }>)
    : [];

  return (
    <GoldGlassModal
      open={Boolean(note)}
      onClose={() => {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
        onClose();
      }}
      maxWidthClass="max-w-2xl"
      title={<span dir="auto" className="font-arabic truncate">{note.title}</span>}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-end gap-2 flex-wrap border-b border-border pb-2.5 print:hidden">
          <button
            type="button"
            onClick={() => onExportWord(note)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface hover:border-primary/50 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5 text-primary" />
            <span>Export Word (.doc)</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface hover:border-primary/50 text-xs font-semibold"
          >
            <Printer className="w-3.5 h-3.5 text-primary" />
            <span>Print / PDF</span>
          </button>
        </div>

        {/* QUIZ */}
        {tool === 'quiz' && quizItems.length > 0 && (
          <div className="space-y-4 max-h-[60vh] overflow-y-auto pe-1">
            {quizItems.map((q, qi) => {
              const picked = quizAnswers[qi];
              return (
                <div key={qi} className="rounded-xl border border-border bg-background/70 p-3.5 space-y-2">
                  <p dir="auto" className="text-sm font-semibold text-foreground font-arabic">
                    {qi + 1}. {q.question}
                  </p>
                  <div className="space-y-1.5">
                    {(q.options || []).map((opt, oi) => {
                      const isPicked = picked === oi;
                      const isCorrect = oi === q.correctIndex;
                      let cls = 'border-border bg-surface hover:border-primary/50';
                      if (picked !== undefined) {
                        if (isCorrect) cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
                        else if (isPicked) cls = 'border-red-500 bg-red-500/15 text-red-700 dark:text-red-300';
                      }
                      return (
                        <button
                          key={oi}
                          type="button"
                          dir="auto"
                          onClick={() => setQuizAnswers((prev) => ({ ...prev, [qi]: oi }))}
                          className={`w-full text-start px-3 py-2 rounded-lg border text-xs font-medium transition-colors font-arabic ${cls}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {picked !== undefined && q.explanation && (
                    <p dir="auto" className="text-xs text-muted-foreground pt-1 font-arabic">
                      {q.explanation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* FLASHCARDS */}
        {tool === 'flashcards' && flashcards.length > 0 && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setCardFlipped((v) => !v)}
              className="w-full min-h-[180px] rounded-2xl border-2 border-primary/30 bg-background p-6 flex flex-col items-center justify-center text-center space-y-2 hover:border-primary transition-colors"
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                {cardFlipped ? 'Answer (Click to flip)' : 'Question / Term (Click to flip)'}
              </span>
              <p dir="auto" className="text-base font-bold text-foreground font-arabic leading-relaxed">
                {cardFlipped ? flashcards[cardIndex]?.back : flashcards[cardIndex]?.front}
              </p>
            </button>
            <div className="flex items-center justify-between">
              <button
                type="button"
                disabled={cardIndex === 0}
                onClick={() => {
                  setCardFlipped(false);
                  setCardIndex((i) => Math.max(0, i - 1));
                }}
                className="px-3 py-1.5 rounded-lg border border-border text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <span className="text-xs text-muted-foreground">
                {cardIndex + 1} / {flashcards.length}
              </span>
              <button
                type="button"
                disabled={cardIndex >= flashcards.length - 1}
                onClick={() => {
                  setCardFlipped(false);
                  setCardIndex((i) => Math.min(flashcards.length - 1, i + 1));
                }}
                className="px-3 py-1.5 rounded-lg border border-border text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* SLIDE DECK & VIDEO OVERVIEW */}
        {(tool === 'slide_deck' || tool === 'video_overview') && slides.length > 0 && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-primary/30 bg-background p-5 space-y-3 min-h-[200px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-primary">
                  Slide {slideIndex + 1} of {slides.length}
                </span>
                {slides[slideIndex]?.narration && (
                  <button
                    type="button"
                    onClick={() => handleSpeakText(slides[slideIndex].narration || '')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/15 text-primary-strong text-xs font-semibold"
                  >
                    {speaking ? <Square className="w-3 h-3" /> : <Volume2 className="w-3.5 h-3.5" />}
                    <span>{speaking ? 'Stop Voiceover' : 'Play Voiceover'}</span>
                  </button>
                )}
              </div>
              <h3 dir="auto" className="text-base font-bold text-foreground font-arabic">
                {slides[slideIndex]?.title}
              </h3>
              <ul className="list-disc ps-5 space-y-1.5 text-sm text-foreground">
                {(slides[slideIndex]?.bullets || []).map((b, bi) => (
                  <li key={bi} dir="auto" className="font-arabic">
                    {b}
                  </li>
                ))}
              </ul>
              {slides[slideIndex]?.narration && (
                <p dir="auto" className="text-xs text-muted-foreground border-t border-border pt-2 font-arabic">
                  {slides[slideIndex].narration}
                </p>
              )}
            </div>
            <div className="flex items-center justify-between">
              <button
                type="button"
                disabled={slideIndex === 0}
                onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                className="px-3 py-1.5 rounded-lg border border-border text-xs font-semibold disabled:opacity-40"
              >
                Previous Slide
              </button>
              <button
                type="button"
                disabled={slideIndex >= slides.length - 1}
                onClick={() => setSlideIndex((i) => Math.min(slides.length - 1, i + 1))}
                className="px-3 py-1.5 rounded-lg border border-border text-xs font-semibold disabled:opacity-40"
              >
                Next Slide
              </button>
            </div>
          </div>
        )}

        {/* AUDIO OVERVIEW */}
        {tool === 'audio_overview' && dialogue.length > 0 && (
          <div className="space-y-3 max-h-[60vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => handleSpeakText(dialogue.map((d) => `${d.speaker}: ${d.text}`).join('. '))}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
            >
              {speaking ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-4 h-4" />}
              <span>{speaking ? 'Stop Audio Overview' : 'Listen to Audio Overview'}</span>
            </button>
            <div className="space-y-2">
              {dialogue.map((d, di) => (
                <div key={di} className="rounded-xl border border-border bg-background/70 p-3 space-y-1">
                  <span className="text-[11px] font-bold text-primary">{d.speaker}</span>
                  <p dir="auto" className="text-xs sm:text-sm text-foreground font-arabic leading-relaxed">
                    {d.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MIND MAP */}
        {tool === 'mind_map' && branches.length > 0 && (
          <div className="space-y-3 max-h-[60vh] overflow-y-auto">
            <div className="rounded-xl bg-primary/15 border border-primary/30 p-3 text-center font-bold text-sm text-foreground" dir="auto">
              {String(data.root || note.title)}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {branches.map((br, bi) => (
                <div key={bi} className="rounded-xl border border-border bg-background/70 p-3 space-y-1.5">
                  <h4 dir="auto" className="text-xs font-bold text-primary font-arabic">
                    {br.title}
                  </h4>
                  <ul className="list-disc ps-4 space-y-1 text-xs text-foreground">
                    {(br.nodes || []).map((n, ni) => (
                      <li key={ni} dir="auto" className="font-arabic">
                        {n}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TIMELINE */}
        {tool === 'timeline' && events.length > 0 && (
          <div className="space-y-3 max-h-[60vh] overflow-y-auto border-s-2 border-primary/40 ps-4 ms-2">
            {events.map((ev, ei) => (
              <div key={ei} className="rounded-xl border border-border bg-background/70 p-3 space-y-1">
                <span className="text-[10px] font-bold uppercase text-primary">{ev.step}</span>
                <h4 dir="auto" className="text-sm font-bold text-foreground font-arabic">{ev.title}</h4>
                <p dir="auto" className="text-xs text-muted-foreground font-arabic">{ev.detail}</p>
              </div>
            ))}
          </div>
        )}

        {/* COMICS / STORYBOARD */}
        {tool === 'comics' && panels.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[60vh] overflow-y-auto">
            {panels.map((p, pi) => (
              <div key={pi} className="rounded-xl border border-border bg-background/80 p-3.5 space-y-2">
                <p className="text-[11px] font-bold text-primary">{p.scene}</p>
                <div className="rounded-lg bg-surface p-2 text-xs" dir="auto">
                  <strong className="text-primary">Student:</strong> {p.student}
                </div>
                <div className="rounded-lg bg-primary/10 p-2 text-xs" dir="auto">
                  <strong className="text-primary-strong">Teacher:</strong> {p.teacher}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* INFOGRAPHIC */}
        {tool === 'infographic' && (stats.length > 0 || infoSections.length > 0) && (
          <div className="space-y-3 max-h-[60vh] overflow-y-auto">
            <h3 dir="auto" className="text-base font-bold text-center text-foreground font-arabic">
              {String(data.headline || note.title)}
            </h3>
            {stats.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {stats.map((st, si) => (
                  <div key={si} className="rounded-xl border border-primary/25 bg-primary/8 p-2.5 text-center">
                    <div className="text-sm font-bold text-primary-strong">{st.value}</div>
                    <div className="text-[11px] text-muted-foreground">{st.label}</div>
                  </div>
                ))}
              </div>
            )}
            {infoSections.map((sec, si) => (
              <div key={si} className="rounded-xl border border-border bg-background/70 p-3 space-y-1">
                <h4 dir="auto" className="text-xs font-bold text-primary font-arabic">{sec.title}</h4>
                <ul className="list-disc ps-4 space-y-1 text-xs text-foreground">
                  {(sec.points || []).map((pt, pti) => (
                    <li key={pti} dir="auto" className="font-arabic">{pt}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        {/* FALLBACK PLAIN / REPORTS TEXT */}
        {(tool === 'reports' ||
          tool === 'saved_answer' ||
          (quizItems.length === 0 &&
            flashcards.length === 0 &&
            slides.length === 0 &&
            dialogue.length === 0 &&
            branches.length === 0 &&
            events.length === 0 &&
            panels.length === 0 &&
            stats.length === 0 &&
            infoSections.length === 0)) && (
          <div className="max-h-[60vh] overflow-y-auto rounded-xl border border-border bg-background/70 p-4">
            <p dir="auto" className="text-xs sm:text-sm text-foreground whitespace-pre-line leading-relaxed font-arabic">
              {note.content}
            </p>
          </div>
        )}
      </div>
    </GoldGlassModal>
  );
}
