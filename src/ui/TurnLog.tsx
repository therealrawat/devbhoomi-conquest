import { ChevronDown, ChevronUp, ScrollText } from 'lucide-react';
import { useState } from 'react';
import type { TurnLogEntry } from '../store/gameStore';

interface TurnLogProps {
    entries: TurnLogEntry[];
}

export function TurnLog({ entries }: TurnLogProps) {
    const [open, setOpen] = useState(false);

    if (entries.length === 0) return null;

    const latest = entries[entries.length - 1];
    const visible = entries.slice(-6).reverse();

    return (
        <aside
            onPointerDown={(e) => e.stopPropagation()}
            className="desktop-hud-only pointer-events-auto fixed right-3 bottom-12 z-20 w-72 max-w-[calc(100vw-1.5rem)]"
        >
            <div className="kenney-frame overflow-hidden bg-panel-bg">
                <button
                    type="button"
                    onClick={() => setOpen((v) => !v)}
                    aria-expanded={open}
                    className="flex min-h-10 w-full cursor-pointer items-center gap-2 px-3 text-left text-xs transition-colors hover:bg-panel-raised"
                >
                    <ScrollText className="h-4 w-4 shrink-0 text-muted-ink" strokeWidth={1.5} />
                    <span className="min-w-0 flex-1 truncate text-ink-secondary">
                        {open ? 'Turn chronicle' : latest.text}
                    </span>
                    <span className="shrink-0 text-xs text-muted-ink tabular-nums">
                        T{latest.turn}
                    </span>
                    {open ? (
                        <ChevronDown className="h-4 w-4 shrink-0 text-muted-ink" strokeWidth={1.5} />
                    ) : (
                        <ChevronUp className="h-4 w-4 shrink-0 text-muted-ink" strokeWidth={1.5} />
                    )}
                </button>

                {open && (
                    <ul className="atlas-enter max-h-48 divide-y divide-panel-border overflow-y-auto border-t border-panel-border">
                        {visible.map((entry) => (
                            <li
                                key={entry.id}
                                className="flex items-start justify-between gap-2 px-3 py-2 text-xs leading-snug"
                            >
                                <span className="text-parchment">{entry.text}</span>
                                <span className="shrink-0 text-muted-ink tabular-nums">
                                    T{entry.turn}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </aside>
    );
}
