import { Component, type ErrorInfo, type ReactNode } from 'react'
import { ErrorState } from '../components/ErrorState'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

export class AppErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error('Unhandled page error', error, info)
    }
  }

  override render(): ReactNode {
    if (this.state.hasError) return <ErrorState />
    return this.props.children
  }
}
