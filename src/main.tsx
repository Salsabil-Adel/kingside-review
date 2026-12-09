import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { ChessComClient } from './services/chesscom/client';
import { browserStorage, CoachSettingsStore } from './coach/settings';
import { createBrowserSpeech } from './coach/speech';
import { AnalysisCache } from './engine/cache';
import { EngineController } from './engine/controller';
import { createStockfishEngine } from './engine/loader';
import { createChessJsRules } from './rules/chessJsRules';
import { createChessJsValidator } from './services/pgn/chessJsValidator';

const services = {
  client: new ChessComClient(),
  validator: createChessJsValidator(),
  rules: createChessJsRules(),
  engine: new EngineController(() => createStockfishEngine()),
  speech: createBrowserSpeech(),
  coachStore: new CoachSettingsStore(browserStorage()),
  cache: new AnalysisCache(),
};

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App services={services} />
  </StrictMode>,
);
