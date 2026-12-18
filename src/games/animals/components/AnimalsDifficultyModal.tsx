import { useLanguage } from "@/LanguageContext";
import { ANIMAL_IMAGES } from "../animals";
import type { AnimalKind, AnimalsDuration } from "../types";

type AnimalsDifficultyModalProps = {
    onSelect: (duration: AnimalsDuration) => void;
};

const OPTIONS: AnimalsDuration[] = [5, 10, 15];

// Faces shown on the options: one for 5 minutes, two for 10, three for 15.
const PICKER_FACES: AnimalKind[] = ["pig", "monkey", "panda"];

// Choose how long the game lasts: 5, 10 or 15 minutes.
function AnimalsDifficultyModal({ onSelect }: AnimalsDifficultyModalProps) {
    const { t } = useLanguage();
    const descriptions = [t.animals.shortGame, t.animals.mediumGame, t.animals.longGame];

    return (
        <div className="animals__backdrop">
            <div className="animals__modal animals__difficulty-modal">
                <h2>{t.animals.chooseTime}</h2>

                <div className="animals__difficulty-options">
                    {OPTIONS.map((duration, optionIndex) => (
                        <button
                            key={duration}
                            className="animals__difficulty-option"
                            onClick={() => onSelect(duration)}
                        >
                            <div className="animals__difficulty-faces">
                                {PICKER_FACES.slice(0, optionIndex + 1).map((kind, index, shown) => (
                                    <img
                                        key={kind}
                                        src={ANIMAL_IMAGES[kind]}
                                        alt=""
                                        style={{ "--face-offset": index - (shown.length - 1) / 2 } as React.CSSProperties}
                                    />
                                ))}
                            </div>

                            <span>{duration} {t.animals.minutes}</span>
                            <small>{descriptions[optionIndex]}</small>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}

export default AnimalsDifficultyModal;
