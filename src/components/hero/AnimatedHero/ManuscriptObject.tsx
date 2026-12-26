import React from 'react'

/**
 * Scene 03 sleek studio-grade digital writing canvas inside the shared morphing vessel:
 * Minimal studio toolbar -> bold "Chapter One" heading -> high-contrast ink typing lines
 * with active terracotta caret -> subtle vertical terracotta story spine + dark "Published" pill.
 */
export function ManuscriptObject() {
  return (
    <div className="ah-manuscript-layer" data-ah-manuscript aria-hidden="true">
      {/* Subtle left accent spine that illuminates when published (visual callback to Scene 02 book spine) */}
      <span className="ah-ms-accent-spine" data-ah-ms-spine />

      <div className="ah-ms-toolbar">
        <div className="ah-ms-dots">
          <span />
          <span />
        </div>
        <span className="ah-ms-published-pill" data-ah-ms-published>
          <span className="ah-ms-dot" data-ah-ms-dot />
          <span>Published</span>
        </span>
      </div>

      <div className="ah-ms-body">
        <p className="ah-ms-heading" data-ah-ms-heading>
          Chapter One
        </p>

        <div className="ah-ms-lines">
          <div className="ah-ms-line-row">
            <span className="ah-ms-line w-[88%] is-ink-1" data-ah-ms-line />
          </div>
          <div className="ah-ms-line-row">
            <span className="ah-ms-line w-[74%] is-ink-2" data-ah-ms-line />
          </div>
          <div className="ah-ms-line-row">
            <span className="ah-ms-line w-[82%] is-ink-3" data-ah-ms-line />
          </div>
          <div className="ah-ms-line-row">
            <span className="ah-ms-line w-[52%] is-ink-4" data-ah-ms-line />
            <span className="ah-ms-caret" data-ah-ms-caret />
          </div>
        </div>
      </div>

      <div className="ah-ms-bottom-meta">
        <span className="ah-ms-meta-chip">Fiction</span>
        <span className="ah-ms-meta-chip is-highlight" data-ah-ms-ready>
          Discoverable on HatchPen
        </span>
      </div>
    </div>
  )
}

export function WritersCopy() {
  return (
    <div className="ah-copy-block" data-ah-copy-writers>
      <div className="ah-mask-wrap">
        <p className="ah-eyebrow" data-ah-writers-reveal>
          FOR WRITERS
        </p>
      </div>
      <div className="ah-mask-wrap">
        <h2 className="ah-scene-headline" data-ah-writers-reveal>
          Share your stories <br className="hidden sm:inline" />
          with <span className="ah-accent-text whitespace-nowrap">real readers.</span>
        </h2>
      </div>
    </div>
  )
}
