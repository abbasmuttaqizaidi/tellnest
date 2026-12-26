import React from 'react'

/**
 * Refined orbital reader medallions connected by clean continuous gradient SVG curves.
 * Placed in an intentional right-hugging orbital arc so it reads as one sleek product graphic.
 */
const READER_NODES = [
  {
    id: 'r1',
    left: '14%',
    top: '8%',
    path: 'M 170 112 C 142 62, 102 42, 56 26',
    variant: 'light',
  },
  {
    id: 'r2',
    left: '96%',
    top: '28%',
    path: 'M 332 132 C 354 114, 368 100, 384 90',
    variant: 'dark',
  },
  {
    id: 'r3',
    left: '91%',
    top: '80%',
    path: 'M 326 196 C 344 218, 354 236, 364 256',
    variant: 'accent',
  },
] as const

export function AudienceComposition() {
  return (
    <div className="ah-audience-layer" data-ah-audience aria-hidden="true">
      <svg
        className="ah-audience-svg"
        viewBox="0 0 400 320"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="ahArcGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--ah-accent)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--ah-accent)" stopOpacity="0.85" />
          </linearGradient>
        </defs>

        {READER_NODES.map((node) => (
          <path
            key={node.id}
            d={node.path}
            className="ah-conn-path"
            stroke="url(#ahArcGrad)"
            data-ah-conn-path
          />
        ))}
      </svg>

      {READER_NODES.map((node) => (
        <div
          key={node.id}
          className={`ah-reader-node is-${node.variant}`}
          data-ah-reader-node
          style={{ left: node.left, top: node.top }}
        >
          <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none">
            <circle cx="10" cy="7.2" r="2.7" fill="currentColor" />
            <path
              d="M4.8 15.6c.75-2.3 2.5-3.4 5.2-3.4s4.45 1.1 5.2 3.4"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
        </div>
      ))}
    </div>
  )
}
