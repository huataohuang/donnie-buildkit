// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { RunningDonut } from '../src/client/chat/RunningDonut.tsx'

afterEach(cleanup)

describe('RunningDonut', () => {
  it('renders a decorative donut SVG without inline styles or SMIL animation', () => {
    const view = render(<RunningDonut />)
    const icon = view.container.firstElementChild!
    expect(icon.tagName).toBe('SPAN')
    expect(icon.getAttribute('aria-hidden')).toBe('true')
    expect(icon.children).toHaveLength(1)
    const svg = icon.firstElementChild!
    expect(svg.tagName).toBe('svg')
    expect(svg.getAttribute('viewBox')).toBe('0 0 64 64')
    expect(svg.querySelectorAll('path')).toHaveLength(2)
    expect(svg.querySelector('path')?.getAttribute('d')).toMatch(/^M/)
    // Brand donut body in chocolate over the cream disc; face and sprinkles as plain shapes.
    expect(svg.querySelectorAll('circle').length).toBeGreaterThanOrEqual(6)
    expect(view.container.querySelector('animate')).toBeNull()
    expect(view.container.querySelector('[style]')).toBeNull()
  })

  it('spins via CSS with the animation gated behind no reduced-motion preference', () => {
    const css = readFileSync(resolve(import.meta.dirname, '../src/client/chat/ChatView.module.css'), 'utf8')
    expect(css).toMatch(/\.runningDonut\s*\{/)
    const gate = css.indexOf('@media (prefers-reduced-motion: no-preference)')
    const spin = css.indexOf('runningDonutSpin')
    const keyframes = css.indexOf('@keyframes runningDonutSpin')
    expect(spin).toBeGreaterThan(gate)
    expect(keyframes).toBeGreaterThan(spin)
    expect(css).not.toMatch(/runningWhale/)
  })
})
