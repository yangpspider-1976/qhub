'use client'

import { useEffect, useState } from 'react'
import { fetchUserProfile } from './supabase/client'

export type UserRole = 'admin' | 'staff' | 'client' | null

export function useUserRole(): UserRole {
  const [role, setRole] = useState<UserRole>(null)

  useEffect(() => {
    fetchUserProfile().then(({ data }) => {
      setRole(data?.role ?? null)
    })
  }, [])

  return role
}
