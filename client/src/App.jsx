import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { AuthProvider } from './context/AuthContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Layout from './components/Layout.jsx';
import Loading from './components/Loading.jsx';
import PageErrorBoundary from './components/PageErrorBoundary.jsx';
import Login from './pages/Login.jsx';
import Signup from './pages/Signup.jsx';
import Dashboard from './pages/Dashboard.jsx';
import MonitorForm from './pages/MonitorForm.jsx';

// The detail page is the only one that uses Recharts, which is most of the
// bundle. Loading it on demand keeps login and the dashboard fast; the chart
// code is downloaded the first time a monitor is opened.
const MonitorDetail = lazy(() => import('./pages/MonitorDetail.jsx'));

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<Layout />}>
            <Route path="/" element={<Dashboard />} />
            {/* React Router ranks the fixed /monitors/new above /monitors/:id,
                so "new" is never read as an id. */}
            <Route path="/monitors/new" element={<MonitorForm />} />
            <Route
              path="/monitors/:id"
              element={
                <PageErrorBoundary>
                  <Suspense fallback={<Loading />}>
                    <MonitorDetail />
                  </Suspense>
                </PageErrorBoundary>
              }
            />
            <Route path="/monitors/:id/edit" element={<MonitorForm />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
