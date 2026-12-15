import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { api } from '../services/api'

/** 未登录访问时跳到登录页，登录后回到原地址 */
export function RequireAuth(props: { children: ReactNode }) {
  const loc = useLocation()
  if (!api.session()) {
    const redirect = encodeURIComponent(loc.pathname + loc.search)
    return <Navigate to={`/login?redirect=${redirect}`} replace />
  }
  return <>{props.children}</>
}
