import React, { useState, useEffect } from 'react'
import { getOptimizedImageUrl, generateImageSrcSet } from '../lib/image'
import defaultBookCoverAsset from '../assets/default-book-cover.webp'

const isDefaultBookCoverUrl = (url?: string | null): boolean => {
  if (!url) return true
  const trimmed = url.trim()
  if (!trimmed) return true
  return (
    trimmed === defaultBookCoverAsset ||
    trimmed === '/default-book-cover.webp' ||
    trimmed.endsWith('/default-book-cover.webp')
  )
}

export interface OptimizedImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string
  alt: string
  width?: number
  height?: number
  quality?: number
  aspectRatio?: '2/3' | '3/4' | '1/1' | '16/9' | string
  priority?: boolean
  sizes?: string
  fallbackSrc?: string
  showPlaceholder?: boolean
  containerClassName?: string
}

/**
 * OptimizedImage Component
 * Features:
 * - Dynamic CDN optimization (WebP/AVIF auto-negotiation, size clamping, quality compression)
 * - Viewport-aware responsive `srcset`
 * - Instant unified default-cover resolution (eager + sync decoding to prevent cover delay/flicker)
 * - Graceful fallback on broken or inaccessible URLs
 * - Modern native `fetchPriority` and `decoding`
 */
export function OptimizedImage({
  src,
  alt,
  width,
  height,
  quality = 80,
  priority = false,
  sizes,
  fallbackSrc = defaultBookCoverAsset,
  showPlaceholder = true,
  className = '',
  containerClassName = '',
  style,
  onLoad,
  onError,
  ...rest
}: OptimizedImageProps) {
  const [hasError, setHasError] = useState(false)

  useEffect(() => {
    setHasError(false)
  }, [src])

  const effectiveFallback = fallbackSrc || defaultBookCoverAsset
  const usesDefaultCover =
    hasError ||
    (effectiveFallback === defaultBookCoverAsset && isDefaultBookCoverUrl(src))
  const activeSrc = usesDefaultCover ? effectiveFallback : src

  // Optimized base URL (skip transforms for bundled default asset)
  const optimizedSrc = usesDefaultCover
    ? activeSrc
    : getOptimizedImageUrl(activeSrc, {
        width,
        height,
        quality,
      })

  // Responsive srcset (not needed for static default cover asset)
  const srcSet =
    sizes && !usesDefaultCover
      ? generateImageSrcSet(activeSrc, [320, 480, 640, 800, 1080], { quality })
      : undefined

  // Default covers are preloaded once globally; load eagerly & decode synchronously to eliminate pop-in flicker
  const shouldLoadEagerly = priority || usesDefaultCover

  return (
    <div className={`relative overflow-hidden ${containerClassName}`}>
      <img
        src={optimizedSrc}
        srcSet={srcSet}
        sizes={sizes}
        alt={alt}
        width={width}
        height={height}
        loading={shouldLoadEagerly ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        decoding={usesDefaultCover ? 'sync' : 'async'}
        onLoad={(e) => {
          onLoad?.(e)
        }}
        onError={(e) => {
          if (!hasError) {
            setHasError(true)
          }
          onError?.(e)
        }}
        className={className}
        style={style}
        {...rest}
      />
    </div>
  )
}
