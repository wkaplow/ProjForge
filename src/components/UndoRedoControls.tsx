import { ChevronDown, History, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export interface HistoryListItem {
  steps: number;
  label: string;
  timestamp: string;
}

interface UndoRedoControlsProps {
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  lastUndoLabel: string | null;
  nextRedoLabel: string | null;
  undoHistory: HistoryListItem[];
  redoHistory: HistoryListItem[];
  onUndo: (steps?: number) => void;
  onRedo: (steps?: number) => void;
  onClearHistory: () => void;
}

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function UndoRedoControls({
  canUndo,
  canRedo,
  undoCount,
  redoCount,
  lastUndoLabel,
  nextRedoLabel,
  undoHistory,
  redoHistory,
  onUndo,
  onRedo,
  onClearHistory,
}: UndoRedoControlsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [hoveredUndoSteps, setHoveredUndoSteps] = useState<number | null>(null);
  const [hoveredRedoSteps, setHoveredRedoSteps] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const totalHistory = undoCount + redoCount;

  return (
    <div ref={containerRef} className="relative flex items-center">
      <div
        role="group"
        aria-label="Undo and Redo controls"
        className="inline-flex items-center border border-slate-200 rounded-lg bg-white divide-x divide-slate-200"
      >
        <button
          type="button"
          disabled={!canUndo}
          onClick={() => onUndo(1)}
          title={
            lastUndoLabel
              ? `Undo: ${lastUndoLabel} (Ctrl/Cmd+Z)`
              : 'Nothing to undo (Ctrl/Cmd+Z)'
          }
          aria-label={lastUndoLabel ? `Undo: ${lastUndoLabel}` : 'Undo last change'}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-50 disabled:text-slate-400 disabled:hover:bg-white disabled:cursor-not-allowed transition-colors rounded-l-lg whitespace-nowrap"
        >
          <Undo2 className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden md:inline">Undo</span>
          {undoCount > 0 && (
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {undoCount}
            </span>
          )}
        </button>

        <button
          type="button"
          disabled={!canRedo}
          onClick={() => onRedo(1)}
          title={
            nextRedoLabel
              ? `Redo: ${nextRedoLabel} (Ctrl/Cmd+Shift+Z)`
              : 'Nothing to redo (Ctrl/Cmd+Shift+Z)'
          }
          aria-label={nextRedoLabel ? `Redo: ${nextRedoLabel}` : 'Redo last undone change'}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-50 disabled:text-slate-400 disabled:hover:bg-white disabled:cursor-not-allowed transition-colors whitespace-nowrap"
        >
          <Redo2 className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden md:inline">Redo</span>
          {redoCount > 0 && (
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {redoCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label="Open undo and redo history"
          title="View undo & redo history"
          className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs transition-colors rounded-r-lg ${
            menuOpen
              ? 'bg-slate-100 text-slate-900'
              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <ChevronDown className="w-3 h-3" />
        </button>
      </div>

      {menuOpen && (
        <div
          role="menu"
          aria-label="Undo and Redo history"
          className="absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden"
        >
          <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
            <div className="flex items-center gap-2">
              <History className="w-3.5 h-3.5 text-slate-500" />
              <span className="text-xs font-semibold text-slate-900">Edit History</span>
              {totalHistory > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {undoCount} undo · {redoCount} redo
                </span>
              )}
            </div>
            {totalHistory > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClearHistory();
                  setMenuOpen(false);
                }}
                className="text-[11px] font-medium text-slate-500 hover:text-red-600 transition-colors"
              >
                Clear
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto py-1.5">
            {totalHistory === 0 ? (
              <div className="px-4 py-6 text-center">
                <RotateCcw className="w-5 h-5 text-slate-300 mx-auto mb-2" />
                <p className="text-xs font-medium text-slate-700">No recorded edits yet</p>
                <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">
                  Changes to requirements, domains, releases, dependencies, and projects appear here so you can step backward or forward anytime.
                </p>
              </div>
            ) : (
              <>
                {redoHistory.length > 0 && (
                  <div className="pb-1">
                    <div className="px-3.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Redo Queue ({redoHistory.length})
                    </div>
                    <div
                      onMouseLeave={() => setHoveredRedoSteps(null)}
                      className="divide-y divide-slate-100"
                    >
                      {[...redoHistory].reverse().map((item) => {
                        const highlighted =
                          hoveredRedoSteps !== null && item.steps <= hoveredRedoSteps;
                        return (
                          <button
                            key={`redo-${item.steps}-${item.timestamp}`}
                            type="button"
                            onMouseEnter={() => setHoveredRedoSteps(item.steps)}
                            onClick={() => {
                              onRedo(item.steps);
                              setHoveredRedoSteps(null);
                              setMenuOpen(false);
                            }}
                            className={`w-full px-3.5 py-2 text-left flex items-start justify-between gap-2 transition-colors ${
                              highlighted ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-50 text-slate-600'
                            }`}
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              <Redo2 className="w-3.5 h-3.5 mt-0.5 shrink-0 text-blue-600" />
                              <span className="text-xs leading-snug break-words">
                                {item.label}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                              {hoveredRedoSteps === item.steps
                                ? `Redo ${item.steps}`
                                : formatShortTime(item.timestamp)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="px-3.5 py-1.5 bg-slate-50 border-y border-slate-200 flex items-center justify-between text-[11px] font-medium text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-blue-600" aria-hidden="true" />
                    Current workspace state
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">Saved</span>
                </div>

                {undoHistory.length > 0 && (
                  <div className="pt-1">
                    <div className="px-3.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Undo Stack ({undoHistory.length})
                    </div>
                    <div
                      onMouseLeave={() => setHoveredUndoSteps(null)}
                      className="divide-y divide-slate-100"
                    >
                      {undoHistory.map((item) => {
                        const highlighted =
                          hoveredUndoSteps !== null && item.steps <= hoveredUndoSteps;
                        return (
                          <button
                            key={`undo-${item.steps}-${item.timestamp}`}
                            type="button"
                            onMouseEnter={() => setHoveredUndoSteps(item.steps)}
                            onClick={() => {
                              onUndo(item.steps);
                              setHoveredUndoSteps(null);
                              setMenuOpen(false);
                            }}
                            className={`w-full px-3.5 py-2 text-left flex items-start justify-between gap-2 transition-colors ${
                              highlighted ? 'bg-amber-50 text-amber-950' : 'hover:bg-slate-50 text-slate-800'
                            }`}
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              <Undo2 className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-500" />
                              <span className="text-xs leading-snug break-words">
                                {item.label}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                              {hoveredUndoSteps === item.steps
                                ? `Undo ${item.steps}`
                                : formatShortTime(item.timestamp)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="px-3.5 py-2 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500">
            <span>
              <kbd className="px-1 py-0.5 font-mono text-[10px] bg-white border border-slate-200 rounded">
                Ctrl/⌘Z
              </kbd>{' '}
              Undo
            </span>
            <span>
              <kbd className="px-1 py-0.5 font-mono text-[10px] bg-white border border-slate-200 rounded">
                Ctrl/⌘⇧Z
              </kbd>{' '}
              Redo
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
