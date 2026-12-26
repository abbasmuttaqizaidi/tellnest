import React from 'react'
import { ArrowUp, Search } from 'lucide-react'

interface SearchObjectProps {
  queryTextRef: React.RefObject<HTMLSpanElement | null>
}

/**
 * Scene 01 visual representation inside the shared morphing vessel.
 * Purely graphical — uses refs directly so typing updates zero React state.
 */
export function SearchObject({ queryTextRef }: SearchObjectProps) {
  return (
    <div className="ah-search-layer" data-ah-search-layer aria-hidden="true">
      <span className="ah-search-icon" data-ah-search-chrome>
        <Search className="w-4 h-4" strokeWidth={2} />
      </span>

      <span className="ah-search-query-wrap">
        <span ref={queryTextRef} data-ah-query-text suppressHydrationWarning />
        <span className="ah-search-cursor" data-ah-search-chrome />
      </span>

      <span className="ah-search-submit" data-ah-search-submit>
        <ArrowUp className="w-4 h-4" strokeWidth={2.2} />
      </span>
    </div>
  )
}
