import React, { useEffect, useState } from 'react'
import {
  authApi,
  clearAuthSession,
  getStoredUser,
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
} from './api/client'
import { AdminDashboard } from './pages/AdminDashboard'
import { DoctorCommandCenter } from './pages/DoctorCommandCenter'
import { LoginPage } from './pages/LoginPage'
import { PatientPortal } from './pages/PatientPortal'
import { StaffPortal } from './pages/StaffPortal'
import type { User } from './types'

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(() => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY)
    if (!token) return null
    return getStoredUser()
  })

  const handleLogout = () => {
    clearAuthSession()
    setUser(null)
  }

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY)
    if (token) {
      authApi
        .getMe()
        .then((freshUser) => {
          localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(freshUser))
          setUser(freshUser)
        })
        .catch(() => {
          // 401 is handled by the axios interceptor event
        })
    }

    const onUnauthorized = () => {
      clearAuthSession()
      setUser(null)
    }
    window.addEventListener('medifront:unauthorized', onUnauthorized)
    return () => {
      window.removeEventListener('medifront:unauthorized', onUnauthorized)
    }
  }, [])

  if (!user) {
    return <LoginPage onAuthenticated={setUser} />
  }

  if (user.role === 'patient') {
    return <PatientPortal user={user} onLogout={handleLogout} />
  }

  if (user.role === 'doctor') {
    return <DoctorCommandCenter user={user} onLogout={handleLogout} />
  }

  if (user.role === 'staff') {
    return <StaffPortal user={user} onLogout={handleLogout} />
  }

  if (user.role === 'admin') {
    return <AdminDashboard user={user} onLogout={handleLogout} />
  }

  return <LoginPage onAuthenticated={setUser} />
}

export default App
