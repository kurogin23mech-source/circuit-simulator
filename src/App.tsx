/**
 * アプリケーションルート
 */

import { useAppStore } from './store/useAppStore.ts'
import { HomePage } from './pages/HomePage.tsx'
import { CoursePage } from './pages/CoursePage.tsx'
import { LineEditPage } from './pages/LineEditPage.tsx'
import { SimulationPage } from './pages/SimulationPage.tsx'

function App() {
  const currentScreen = useAppStore((state) => state.currentScreen)

  switch (currentScreen) {
    case 'home':
      return <HomePage />
    case 'course':
      return <CoursePage />
    case 'lineEdit':
      return <LineEditPage />
    case 'simulation':
      return <SimulationPage />
    default:
      return <HomePage />
  }
}

export default App
