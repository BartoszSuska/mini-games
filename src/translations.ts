import MainMenu from "./pages/MainMenu";

export const translations = {
    pl: {
        mainMenu: {
            title: "Centrum Gier",
        },
        utils: {
            newGame: "Nowa Gra",
            backToMenu: "Powrót do Menu",
            chooseDifficulty: "Wybierz poziom trudności",
            easy: "Łatwy",
            medium: "Średni",
            hard: "Trudny",
            drawOne: "Dobieraj 1 kartę",
            drawThree: "Dobieraj 3 karty",
            oneColor: "Jeden Kolor",
            twoColors: "Dwa Kolory",
            fourColors: "Cztery Kolory",
            victory: "Zwycięstwo!"
        },
        games: {
            solitaire: "Pasjans",
            spider: "Pająk",
            animals: "Zwierzaki",
        },
        animals: {
            chooseTime: "Wybierz czas gry",
            minutes: "minut",
            shortGame: "Krótka gra",
            mediumGame: "Średnia gra",
            longGame: "Długa gra",
            time: "Czas",
            score: "Wynik",
            timeUp: "Koniec czasu!",
            best: "Najlepszy wynik",
            newRecord: "Nowy rekord!",
        },
    },

    en: {
        mainMenu: {
            title: "Game Center",
        },
        utils: {
            newGame: "New Game",
            backToMenu: "Back to Menu",
            chooseDifficulty: "Choose difficulty",
            easy: "Easy",
            medium: "Medium",
            hard: "Hard",
            drawOne: "Draw 1 card",
            drawThree: "Draw 3 cards",
            oneColor: "One Suit",
            twoColors: "Two Suits",
            fourColors: "Four Suits",
            victory: "Victory!",
        },
        games: {
            solitaire: "Solitaire",
            spider: "Spider",
            animals: "Animal Match",
        },
        animals: {
            chooseTime: "Choose game length",
            minutes: "minutes",
            shortGame: "Short game",
            mediumGame: "Medium game",
            longGame: "Long game",
            time: "Time",
            score: "Score",
            timeUp: "Time's up!",
            best: "Best score",
            newRecord: "New record!",
        },
    },
} as const