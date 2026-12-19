import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useLanguage } from "@/LanguageContext";
import { LETTERS } from "../tiles";
import type { AiLevel, LiterkiGameState, Tile } from "../types";
import { TileFace } from "./LiterkiTile";
import ScoreSubmit from "@/scoreboard/ScoreSubmit";

function Modal({ className = "", children }: { className?: string; children: ReactNode }) {
    return (
        <div className="literki__backdrop">
            <div className={`literki__modal ${className}`} role="dialog" aria-modal="true">
                {children}
            </div>
        </div>
    );
}

// Pick the letter a blank tile stands for.
export function BlankPickerModal({ onPick, onCancel }: { onPick: (letter: string) => void; onCancel: () => void }) {
    const { t } = useLanguage();
    return (
        <Modal className="literki__blank-modal">
            <h2>{t.literki.chooseBlank}</h2>
            <div className="literki__letter-grid">
                {LETTERS.map((letter) => (
                    <button key={letter} type="button" className="literki__letter-choice" onClick={() => onPick(letter)}>
                        <TileFace letter={letter} blank />
                    </button>
                ))}
            </div>
            <div className="literki__modal-actions">
                <button type="button" onClick={onCancel}>{t.literki.cancel}</button>
            </div>
        </Modal>
    );
}

// Choose rack tiles to put back in the bag.
export function ExchangeModal({
    rack, maxTiles, onExchange, onCancel,
}: { rack: Tile[]; maxTiles: number; onExchange: (tileIds: number[]) => void; onCancel: () => void }) {
    const { t } = useLanguage();
    const [chosen, setChosen] = useState<Set<number>>(new Set());

    const toggle = (id: number) => setChosen((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else if (next.size < maxTiles) next.add(id);
        return next;
    });

    return (
        <Modal>
            <h2>{t.literki.exchangeTitle}</h2>
            <p className="literki__modal-text">{t.literki.exchangeText}</p>
            <div className="literki__exchange-rack">
                {rack.map((tile) => (
                    <button
                        key={tile.id}
                        type="button"
                        className={`literki__exchange-tile ${chosen.has(tile.id) ? "literki__exchange-tile--chosen" : ""}`}
                        aria-pressed={chosen.has(tile.id)}
                        onClick={() => toggle(tile.id)}
                    >
                        <TileFace letter={tile.letter} blank={tile.letter === null} />
                    </button>
                ))}
            </div>
            <div className="literki__modal-actions">
                <button type="button" onClick={onCancel}>{t.literki.cancel}</button>
                <button type="button" disabled={chosen.size === 0} onClick={() => onExchange([...chosen])}>
                    {t.literki.exchange} {chosen.size > 0 ? `(${chosen.size})` : ""}
                </button>
            </div>
        </Modal>
    );
}

export function ConfirmModal({
    title, text, confirmLabel, onConfirm, onCancel,
}: { title: string; text: string; confirmLabel: string; onConfirm: () => void; onCancel: () => void }) {
    const { t } = useLanguage();
    return (
        <Modal>
            <h2>{title}</h2>
            <p className="literki__modal-text">{text}</p>
            <div className="literki__modal-actions">
                <button type="button" onClick={onCancel}>{t.literki.cancel}</button>
                <button type="button" onClick={onConfirm}>{confirmLabel}</button>
            </div>
        </Modal>
    );
}

const LEVELS: AiLevel[] = ["easy", "normal", "hard"];
// Tiles shown on each level option: one, two or three.
const LEVEL_TILES = ["Ł", "Ś", "Ż"];

// Pick how strong the computer is.
export function LevelPickerModal({ onSelect, onCancel }: { onSelect: (level: AiLevel) => void; onCancel?: () => void }) {
    const { t } = useLanguage();
    return (
        <Modal className="literki__level-modal">
            <h2>{t.literki.chooseLevel}</h2>
            <div className="literki__level-options">
                {LEVELS.map((level, index) => (
                    <button key={level} type="button" className="literki__level-option" onClick={() => onSelect(level)}>
                        <span className="literki__level-tiles">
                            {LEVEL_TILES.slice(0, index + 1).map((letter) => (
                                <span key={letter} className="literki__level-tile">
                                    <TileFace letter={letter} blank={false} />
                                </span>
                            ))}
                        </span>
                        <span className="literki__level-name">{t.literki.levels[level]}</span>
                        <small>{t.literki.levelInfo[level]}</small>
                    </button>
                ))}
            </div>
            {onCancel && (
                <div className="literki__modal-actions literki__modal-actions--single">
                    <button type="button" onClick={onCancel}>{t.literki.cancel}</button>
                </div>
            )}
        </Modal>
    );
}

export function ResultModal({
    state, bestScore, isNewRecord, onNewGame,
}: {
    state: LiterkiGameState;
    bestScore: number | null;
    isNewRecord: boolean;
    onNewGame: () => void;
}) {
    const navigate = useNavigate();
    const { t } = useLanguage();
    const end = state.finished!;
    const title = end.winner === "draw" ? t.literki.draw : end.winner === "you" ? t.literki.won : t.literki.lost;
    const adjustment = (value: number) => (value === 0 ? null : (
        <small>{value > 0 ? "+" : "−"}{Math.abs(value)} {t.literki.leftTiles}</small>
    ));

    return (
        <Modal>
            <h2>{title}</h2>
            <dl className="literki__result-stats">
                <div className={`literki__result-stat ${end.winner === "you" ? "literki__result-stat--winner" : ""}`}>
                    <dt>{t.literki.you}</dt>
                    <dd>{state.scores.you}{adjustment(end.adjustments.you)}</dd>
                </div>
                <div className={`literki__result-stat ${end.winner === "ai" ? "literki__result-stat--winner" : ""}`}>
                    <dt>{t.literki.computer} · {t.literki.levels[state.level]}</dt>
                    <dd>{state.scores.ai}{adjustment(end.adjustments.ai)}</dd>
                </div>
            </dl>
            {isNewRecord ? (
                <p className="literki__result-note literki__result-note--record">{t.literki.newRecord}</p>
            ) : bestScore !== null ? (
                <p className="literki__result-note">{t.literki.best}: {bestScore}</p>
            ) : null}
            <ScoreSubmit game="literki" variant={state.level} value={state.scores.you} />
            <div className="literki__modal-actions">
                <button type="button" onClick={() => navigate("/")}>{t.utils.backToMenu}</button>
                <button type="button" onClick={onNewGame}>{t.utils.newGame}</button>
            </div>
        </Modal>
    );
}
