import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { UpdateAvailableNotice } from './PwaProvider'

describe('service worker update notice', () => {
  it('waits for the user to choose update or later', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    const onDismiss = vi.fn()
    render(
      <UpdateAvailableNotice applying={false} onUpdate={onUpdate} onDismiss={onDismiss} />,
    )

    expect(
      screen.getByText('A new version of OpenLex is available'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Until you choose to reload, this version keeps running/),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reload to update' }))
    await user.click(screen.getByRole('button', { name: 'Later' }))
    expect(onUpdate).toHaveBeenCalledTimes(1)
    expect(onDismiss).toHaveBeenCalledTimes(1)

    const { rerender } = render(
      <UpdateAvailableNotice applying={false} onUpdate={onUpdate} onDismiss={onDismiss} />,
    )
    rerender(<UpdateAvailableNotice applying onUpdate={onUpdate} onDismiss={onDismiss} />)
    expect(screen.getAllByRole('button', { name: 'Updating…' })[0]).toBeDisabled()
  })
})
