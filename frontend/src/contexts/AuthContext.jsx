import React, { createContext, useContext, useState, useEffect } from 'react'
import api from '../services/api'

const AuthContext = createContext(null)

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [projects, setProjects] = useState([])
  const [currentProject, setCurrentProject] = useState(null)
  const [loading, setLoading] = useState(true)

  // Verify token on initial application load
  useEffect(() => {
    const initializeAuth = async () => {
      const token = localStorage.getItem('access_token')
      if (token) {
        try {
          const userRes = await api.get('/auth/me')
          setUser(userRes.data)
          
          // Fetch project list
          const projRes = await api.get('/projects')
          setProjects(projRes.data)
          if (projRes.data.length > 0) {
            // Restore active project preference or select first
            const cachedProjId = localStorage.getItem('selected_project_id')
            const match = projRes.data.find(p => p.id === cachedProjId)
            const activeProj = match || projRes.data[0]
            setCurrentProject(activeProj)
            localStorage.setItem('selected_project_id', activeProj.id)
          }
        } catch (error) {
          console.error("Session restoration failed:", error)
          logout()
        }
      }
      setLoading(false)
    }
    initializeAuth()
  }, [])

  const login = async (username, password) => {
    const params = new URLSearchParams()
    params.append('username', username)
    params.append('password', password)

    const tokenRes = await api.post('/auth/login', params, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    })
    
    const { access_token } = tokenRes.data
    localStorage.setItem('access_token', access_token)
    
    // Fetch profile details
    const userRes = await api.get('/auth/me')
    setUser(userRes.data)

    // Fetch projects
    const projRes = await api.get('/projects')
    setProjects(projRes.data)
    if (projRes.data.length > 0) {
      setCurrentProject(projRes.data[0])
      localStorage.setItem('selected_project_id', projRes.data[0].id)
    }
    return userRes.data
  }

  const register = async (email, password, firstName, lastName) => {
    await api.post('/auth/register', {
      email,
      password,
      first_name: firstName,
      last_name: lastName
    })
  }

  const logout = () => {
    localStorage.removeItem('access_token')
    localStorage.removeItem('selected_project_id')
    setUser(null)
    setProjects([])
    setCurrentProject(null)
  }

  const fetchProjects = async () => {
    try {
      const res = await api.get('/projects')
      setProjects(res.data)
      // Check active project
      if (res.data.length > 0) {
        if (!currentProject || !res.data.find(p => p.id === currentProject.id)) {
          setCurrentProject(res.data[0])
          localStorage.setItem('selected_project_id', res.data[0].id)
        }
      } else {
        setCurrentProject(null)
        localStorage.removeItem('selected_project_id')
      }
    } catch (err) {
      console.error("Failed fetching projects:", err)
    }
  }

  const selectProject = (project) => {
    setCurrentProject(project)
    localStorage.setItem('selected_project_id', project.id)
  }

  return (
    <AuthContext.Provider value={{
      user,
      projects,
      currentProject,
      loading,
      login,
      register,
      logout,
      fetchProjects,
      selectProject
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
