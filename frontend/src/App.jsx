import React from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import Login from './pages/Login'
import Register from './pages/Register'
import Dashboard from './pages/Dashboard'
import Projects from './pages/Projects'
import Queues from './pages/Queues'
import QueueDetails from './pages/QueueDetails'
import Jobs from './pages/Jobs'
import DeadLetterQueue from './pages/DeadLetterQueue'
import JobHistory from './pages/JobHistory'
import Workers from './pages/Workers'
import Settings from './pages/Settings'
import { 
  LayoutDashboard, 
  FolderGit2, 
  ListOrdered, 
  Search, 
  AlertTriangle, 
  History, 
  Cpu, 
  Settings as SettingsIcon, 
  LogOut, 
  Loader2 
} from 'lucide-react'

// Route guard for authenticated views
const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth()
  
  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950">
        <Loader2 className="h-10 w-10 animate-spin text-indigo-500" />
      </div>
    )
  }
  
  if (!user) {
    return <Navigate to="/login" replace />
  }
  
  return children
}

const Layout = ({ children }) => {
  const { user, projects, currentProject, selectProject, logout } = useAuth()
  const location = useLocation()

  const navLinks = [
    { name: 'Dashboard', path: '/', icon: LayoutDashboard },
    { name: 'Projects', path: '/projects', icon: FolderGit2 },
    { name: 'Queues', path: '/queues', icon: ListOrdered },
    { name: 'Job Explorer', path: '/jobs', icon: Search },
    { name: 'Dead Letter Queue', path: '/dlq', icon: AlertTriangle },
    { name: 'Execution History', path: '/history', icon: History },
    { name: 'Workers', path: '/workers', icon: Cpu },
    { name: 'Settings', path: '/settings', icon: SettingsIcon },
  ]

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-950 text-slate-100">
      {/* Sidebar Panel */}
      <aside className="flex w-64 flex-col border-r border-slate-800 bg-slate-900/60 p-4">
        {/* Title branding */}
        <div className="mb-8 flex items-center gap-2 px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 font-bold text-white">
            JS
          </div>
          <span className="text-lg font-bold tracking-tight text-white">Job Scheduler</span>
        </div>

        {/* Project Selector dropdown */}
        {user && projects.length > 0 && (
          <div className="mb-6 px-2">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Workspace Project
            </label>
            <select
              value={currentProject?.id || ''}
              onChange={(e) => {
                const match = projects.find(p => p.id === e.target.value)
                if (match) selectProject(match)
              }}
              className="mt-1 w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-200 focus:border-indigo-500 focus:outline-none"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Navigation list */}
        <nav className="flex-1 space-y-1">
          {navLinks.map((link) => {
            const Icon = link.icon
            const active = location.pathname === link.path || (link.path !== '/' && location.pathname.startsWith(link.path))
            return (
              <Link
                key={link.path}
                to={link.path}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active 
                    ? 'bg-indigo-600/10 text-indigo-400' 
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                {link.name}
              </Link>
            )
          })}
        </nav>

        {/* User Account Controls */}
        {user && (
          <div className="border-t border-slate-800 pt-4 flex items-center justify-between px-2">
            <div className="overflow-hidden">
              <p className="truncate text-xs font-semibold text-slate-200">
                {user.email}
              </p>
              <span className="text-[10px] text-slate-400">Developer</span>
            </div>
            <button
              onClick={logout}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              title="Logout"
            >
              <LogOut className="h-4 w-4 text-rose-500" />
            </button>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <main className="flex flex-1 flex-col overflow-y-auto p-8">
        {children}
      </main>
    </div>
  )
}

const App = () => {
  return (
    <Router>
      <AuthProvider>
        <Routes>
          {/* Unprotected views */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          {/* Protected dashboard endpoints */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout>
                  <Dashboard />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/projects"
            element={
              <ProtectedRoute>
                <Layout>
                  <Projects />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/queues"
            element={
              <ProtectedRoute>
                <Layout>
                  <Queues />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/queues/:id"
            element={
              <ProtectedRoute>
                <Layout>
                  <QueueDetails />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/jobs"
            element={
              <ProtectedRoute>
                <Layout>
                  <Jobs />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/dlq"
            element={
              <ProtectedRoute>
                <Layout>
                  <DeadLetterQueue />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/history"
            element={
              <ProtectedRoute>
                <Layout>
                  <JobHistory />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/workers"
            element={
              <ProtectedRoute>
                <Layout>
                  <Workers />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <Layout>
                  <Settings />
                </Layout>
              </ProtectedRoute>
            }
          />

          {/* Catch-all redirect */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </Router>
  )
}

export default App
