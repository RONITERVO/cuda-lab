import { useEffect, useState } from 'react';
import { CourseProvider } from './curriculum/state';
import { HomeView } from './components/HomeView';
import { ConceptMapView } from './components/ConceptMapView';
import { LabWorkbench } from './components/LabWorkbench';
import { RampDrawer } from './components/Ramps/RampDrawer';
import { MasteryReportModal } from './components/MasteryReportModal';
import { VerifyReceiptView } from './components/VerifyReceiptView';

type RouteState =
  | { view: 'home' }
  | { view: 'map' }
  | { view: 'lab'; labId: string }
  | { view: 'verify'; token: string };

function parseHashRoute(): RouteState {
  const hash = window.location.hash.replace(/^#\/?/, '');
  if (hash === 'map') return { view: 'map' };
  if (hash.startsWith('lab/')) {
    const labId = hash.slice(4);
    if (labId) return { view: 'lab', labId };
  }
  if (hash.startsWith('verify/')) {
    const token = hash.slice(7);
    if (token) return { view: 'verify', token };
  }
  return { view: 'home' };
}

function AppRouter() {
  const [route, setRoute] = useState<RouteState>(parseHashRoute);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    const onHashChange = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (hash: string) => {
    window.location.hash = hash;
    setRoute(parseHashRoute());
  };

  return (
    <>
      {route.view === 'home' && (
        <HomeView
          onOpenLab={(labId) => navigate(`#/lab/${labId}`)}
          onOpenMap={() => navigate('#/map')}
          onOpenReport={() => setReportOpen(true)}
        />
      )}
      {route.view === 'map' && (
        <ConceptMapView
          onBack={() => navigate('#/')}
          onOpenLab={(labId) => navigate(`#/lab/${labId}`)}
        />
      )}
      {route.view === 'lab' && (
        <LabWorkbench
          labId={route.labId}
          onGoHome={() => navigate('#/')}
          onOpenLab={(labId) => navigate(`#/lab/${labId}`)}
          onOpenReport={() => setReportOpen(true)}
        />
      )}
      {route.view === 'verify' && (
        <VerifyReceiptView
          token={route.token}
          onBackHome={() => navigate('#/')}
        />
      )}

      <RampDrawer />
      <MasteryReportModal open={reportOpen} onClose={() => setReportOpen(false)} />
    </>
  );
}

export default function App() {
  return (
    <CourseProvider>
      <AppRouter />
    </CourseProvider>
  );
}
