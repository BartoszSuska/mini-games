import { BrowserRouter, Routes, Route } from 'react-router-dom'
import MainMenu from "./pages/MainMenu.tsx"
import Solitaire from "./pages/Solitaire.tsx"
import Spider from "./pages/Spider.tsx"
import Animals from "./pages/Animals.tsx"
import Literki from "./pages/Literki.tsx"
import Ranking from "./pages/Ranking.tsx"
import './App.css'
import { LanguageProvider } from './LanguageContext.tsx'

function App() {
  return ( 
    <LanguageProvider>
      {/* Same base as vite.config.ts ("/mini-games/"). The trailing slash keeps the
          menu's address at /mini-games/ when the app navigates back to it. */}
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          <Route path="/" element={<MainMenu />} />
          <Route path="/solitaire" element={<Solitaire />} />
          <Route path="/spider" element={<Spider />}/>
          <Route path="/animals" element={<Animals />}/>
          <Route path="/literki" element={<Literki />}/>
          <Route path="/ranking" element={<Ranking />}/>
        </Routes>
      </BrowserRouter>
    </LanguageProvider>
  )

}

export default App
