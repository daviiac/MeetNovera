import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from './components/Toaster';
import { HomePage } from './pages/home/HomePage';

// A sala carrega o cliente de mídia (mediasoup-client): fica em um pacote separado
// para a tela inicial abrir rápido.
const RoomPage = lazy(() => import('./pages/room/RoomPage').then((m) => ({ default: m.RoomPage })));

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route
          path="/sala/:code"
          element={
            <Suspense fallback={<div className="theme-dark" style={{ position: 'fixed', inset: 0, background: 'var(--surface-0)' }} />}>
              <RoomPage />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster />
    </BrowserRouter>
  );
}
