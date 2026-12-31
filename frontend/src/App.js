import React, { useEffect } from 'react';
import './App.css';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import Home from './pages/Home';
import News from './pages/News';
import NewsDetailed from './pages/NewsDetailed';
import Topics from './pages/Topics';
import Schedule from './pages/Schedule';
import Teams from './pages/Teams';
import TeamDetail from './pages/TeamDetail';
import PlayerDetail from './pages/PlayerDetail';
import Rankings from './pages/Rankings';
import ScorecardDetails from './pages/ScorecardDetails';
import LiveScore from './pages/LiveScore';
import Videos from './pages/Videos';
import LandingPage from './pages/Landingpage';
import UserDashboard from './pages/UserDashboard';
import Login from './authentication/Login';
import Signup from './authentication/Signup';
import AdminPanel from './pages/AdminPanel';
import { GuestAccessProvider, useGuestAccess } from './context/GuestAccessContext';
import GuestExpiryModal from './components/GuestExpiryModal';
import SportScoreAttribution from './components/SportScoreAttribution';
import Loader from './components/Loader';

function AppGuard({ children }) {
  const { currentUser, authReady, isGuest, guestExpired } = useGuestAccess();
  if (!authReady) return <Loader message="Loading CricZone..." />;
  if (!currentUser && !isGuest && !guestExpired) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

const ADMIN_ROUTE = (process.env.REACT_APP_ADMIN_ROUTE || '').trim();

function AppContent() {
  const location = useLocation();
  const { guestExpired } = useGuestAccess();
  const isLandingPage = location.pathname === '/';
  const isAuthPage = location.pathname === '/login' || location.pathname === '/signup';
  const isAdminPage = Boolean(ADMIN_ROUTE) && location.pathname === ADMIN_ROUTE;
  const showShell = !isLandingPage && !isAuthPage && !isAdminPage;
  const showGuestBlocker = guestExpired && showShell;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {showShell && <Navbar />}
      <GuestExpiryModal open={showGuestBlocker} />
      <div style={{ flex: 1 }}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          {ADMIN_ROUTE && <Route path={ADMIN_ROUTE} element={<AdminPanel />} />}

          <Route path="/home" element={<AppGuard><Home /></AppGuard>} />
          <Route path="/livescore" element={<AppGuard><LiveScore /></AppGuard>} />
          <Route path="/news" element={<AppGuard><News /></AppGuard>} />
          <Route path="/topics" element={<AppGuard><Topics /></AppGuard>} />
          <Route path="/schedule" element={<AppGuard><Schedule /></AppGuard>} />
          <Route path="/teams" element={<AppGuard><Teams /></AppGuard>} />
          <Route path="/teams/:id" element={<AppGuard><TeamDetail /></AppGuard>} />
          <Route path="/players/:id" element={<AppGuard><PlayerDetail /></AppGuard>} />
          <Route path="/news/:id" element={<AppGuard><NewsDetailed /></AppGuard>} />
          <Route path="/rankings" element={<AppGuard><Rankings /></AppGuard>} />
          <Route path="/scorecard/:matchId" element={<AppGuard><ScorecardDetails /></AppGuard>} />
          <Route path="/videos" element={<AppGuard><Videos /></AppGuard>} />
          <Route path="/dashboard" element={<AppGuard><UserDashboard /></AppGuard>} />
        </Routes>
      </div>
      {showShell && (
        <footer style={{ padding: '4px 12px', margin: 0, borderTop: '1px solid #e2e8f0' }}>
          <SportScoreAttribution />
        </footer>
      )}
    </div>
  );
}

function App() {
  useEffect(() => {
    const storedTheme = localStorage.getItem('criczone_theme');
    if (storedTheme === 'dark') {
      document.body.classList.add('dark-theme');
    }
  }, []);

  return (
    <GuestAccessProvider>
      <Router>
        <AppContent />
      </Router>
    </GuestAccessProvider>
  );
}

export default App;
