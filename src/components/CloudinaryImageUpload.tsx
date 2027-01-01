import React, { useState, useRef, useEffect } from 'react'
import { UploadCloud, CheckCircle2, Loader2, X, Image as ImageIcon, Sparkles } from 'lucide-react'
import { uploadToCloudinary, getOptimizedImageUrl } from '../lib/cloudinary'
import { CloudinaryAssetPickerModal } from './CloudinaryAssetPickerModal'

interface CloudinaryImageUploadProps {
  label: string
  currentImageUrl?: string | null
  onImageUploaded: (url: string) => void
  onImageRemoved?: () => void
  onUploading?: (isUploading: boolean) => void
  folder?: 'banners' | 'covers' | 'avatars'
  recommendedDimensions?: string
  aspectRatioHint?: string
  maxSizeMb?: number
  className?: string
  allowPlatformPicker?: boolean
  allowRemove?: boolean
  deferUpload?: boolean
  onFileSelected?: (file: File, previewUrl: string) => void
  coverMaxWidthClass?: string
}

export const CloudinaryImageUpload: React.FC<CloudinaryImageUploadProps> = ({
  label,
  currentImageUrl,
  onImageUploaded,
  onImageRemoved,
  onUploading,
  folder = 'banners',
  recommendedDimensions,
  aspectRatioHint,
  maxSizeMb = 10,
  className = '',
  allowPlatformPicker = true,
  allowRemove = true,
  deferUpload = false,
  onFileSelected,
  coverMaxWidthClass = 'max-w-[200px] sm:max-w-[260px]',
}) => {
  const [isUploading, setIsUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [imageLoadError, setImageLoadError] = useState(false)
  const [isPickerOpen, setIsPickerOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const deferredPreviewUrlRef = useRef<string | null>(null)

  const revokeDeferredPreview = () => {
    if (deferredPreviewUrlRef.current) {
      try {
        URL.revokeObjectURL(deferredPreviewUrlRef.current)
      } catch {}
      deferredPreviewUrlRef.current = null
    }
  }

  useEffect(() => {
    setImageLoadError(false)
  }, [currentImageUrl])

  useEffect(() => {
    return () => {
      revokeDeferredPreview()
    }
  }, [])

  const isCover = folder === 'covers'
  const effectiveRecommendedDimensions = recommendedDimensions ?? (isCover ? '512 × 763 px' : '1200 × 500 px')
  const effectiveAspectRatioHint = aspectRatioHint ?? (isCover ? 'Portrait' : 'Landscape (~21:9 or 16:9)')

  const handleFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a valid image file (PNG, JPG, WebP, etc.).')
      return
    }

    if (file.size > maxSizeMb * 1024 * 1024) {
      setUploadError(`Image file is too large (${(file.size / 1024 / 1024).toFixed(1)}MB). Max allowed is ${maxSizeMb}MB.`)
      return
    }

    setUploadError(null)
    setImageLoadError(false)

    // Defer Cloudinary upload until explicit manuscript save when configured
    if (deferUpload) {
      revokeDeferredPreview()
      const previewUrl = URL.createObjectURL(file)
      deferredPreviewUrlRef.current = previewUrl
      if (onFileSelected) {
        onFileSelected(file, previewUrl)
      } else {
        onImageUploaded(previewUrl)
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
      return
    }

    setIsUploading(true)
    onUploading?.(true)

    try {
      const res = await uploadToCloudinary(file, folder)
      onImageUploaded(res.secure_url)
    } catch (err: any) {
      console.error('[CloudinaryUpload] Error:', err)
      setUploadError(err.message || 'Failed to upload to Cloudinary. Check network.')
    } finally {
      setIsUploading(false)
      onUploading?.(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0])
    }
  }

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <label className="block text-[11px] font-mono text-[var(--ink-secondary)]">
          {label}
        </label>
        <span className="text-[10px] font-mono text-[var(--ink-faint)]">
          {effectiveRecommendedDimensions} • {effectiveAspectRatioHint}
        </span>
      </div>

      {currentImageUrl && !imageLoadError ? (
        <>
          <div
            className={`relative group overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] ${
            isCover ? `w-full ${coverMaxWidthClass} mx-auto aspect-[512/763] shadow-md` : 'w-full'
          }`}
        >
          <img
            src={getOptimizedImageUrl(currentImageUrl, { width: 900, quality: 'auto' })}
            alt="Uploaded preview"
            onError={() => setImageLoadError(true)}
            className={`w-full object-cover object-center ${
              isCover ? 'h-full aspect-[512/763]' : 'h-32 sm:h-40'
            }`}
          />
          {/* Desktop hover overlay only (mobile uses dedicated touch buttons below preview) */}
          <div
            className={`hidden sm:flex absolute inset-0 bg-black/65 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity items-center justify-center p-4 ${
              isCover ? 'flex-col gap-2' : 'gap-2 flex-wrap'
            }`}
          >
            {allowPlatformPicker && (
              <button
                type="button"
                onClick={() => setIsPickerOpen(true)}
                disabled={isUploading}
                className="w-full max-w-[170px] px-3 py-1.5 rounded-md bg-white text-black border border-slate-200 hover:bg-slate-50 text-xs font-mono font-medium transition cursor-pointer shadow-xs text-center"
              >
                Choose from Library
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="w-full max-w-[170px] px-2.5 py-1.5 rounded-md bg-[var(--bg-canvas)] text-[var(--ink-primary)] text-xs font-mono font-medium hover:bg-[var(--bg-subtle)] transition cursor-pointer flex items-center justify-center gap-1.5 shadow"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              <span>Upload New</span>
            </button>
            {onImageRemoved && allowRemove && (
              <button
                type="button"
                onClick={() => {
                  revokeDeferredPreview()
                  onImageRemoved()
                }}
                disabled={isUploading}
                className="w-full max-w-[170px] px-2.5 py-1.5 rounded-md bg-rose-600/90 text-white text-xs font-mono font-medium hover:bg-rose-700 transition cursor-pointer flex items-center justify-center gap-1.5 shadow"
              >
                <X className="h-3.5 w-3.5" />
                <span>Remove</span>
              </button>
            )}
          </div>
          <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/75 text-emerald-400 font-mono text-[10px] flex items-center gap-1 pointer-events-none">
            <CheckCircle2 className="h-3 w-3" />
            <span>{currentImageUrl.startsWith('blob:') ? 'Ready to upload' : 'Optimized'}</span>
          </div>
        </div>

        {/* Mobile / touch controls when hover is unavailable */}
        <div className="flex sm:hidden items-center justify-center gap-1.5 pt-1.5 flex-wrap">
          {allowPlatformPicker && (
            <button
              type="button"
              onClick={() => setIsPickerOpen(true)}
              disabled={isUploading}
              className="py-1 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] text-[11px] font-mono cursor-pointer active:scale-95 transition-transform"
            >
              Choose Library
            </button>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="py-1 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] text-[11px] font-mono cursor-pointer active:scale-95 transition-transform"
          >
            Upload New
          </button>
          {onImageRemoved && allowRemove && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                revokeDeferredPreview()
                onImageRemoved()
              }}
              disabled={isUploading}
              className="py-1 px-2.5 rounded-lg border border-rose-500/40 bg-rose-500/5 text-rose-600 dark:text-rose-400 text-[11px] font-mono font-medium cursor-pointer active:scale-95 transition-transform"
            >
              Remove
            </button>
          )}
        </div>
      </>
      ) : (
        <div className="space-y-2.5">
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`flex flex-col items-center justify-center p-4 sm:p-5 rounded-lg border-2 border-dashed transition-all cursor-pointer ${
              isCover ? 'w-full max-w-[180px] sm:max-w-[260px] mx-auto aspect-[512/763]' : ''
            } ${
              dragOver
                ? 'border-[var(--ink-primary)] bg-[var(--bg-subtle)]'
                : 'border-[var(--border-subtle)] hover:border-[var(--ink-muted)] bg-[var(--bg-canvas)]/60'
            }`}
          >
            {isUploading ? (
              <div className="flex flex-col items-center gap-2 py-2">
                <Loader2 className="h-6 w-6 animate-spin text-[var(--ink-primary)]" />
                <span className="text-xs font-mono text-[var(--ink-secondary)] text-center">
                  Uploading to CDN...
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 text-center p-2">
                <div className="p-2.5 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-muted)]">
                  <ImageIcon className="h-5 w-5" />
                </div>
                <div className="text-xs font-mono text-[var(--ink-primary)] font-medium">
                  {isCover ? 'Upload Book Cover' : 'Click to upload custom image'}
                </div>
                <div className="text-[10px] font-mono text-[var(--ink-faint)] max-w-[200px]">
                  {isCover ? '512 × 763 px (Recommended)' : 'PNG, JPG, WebP'} • Max {maxSizeMb}MB
                </div>
              </div>
            )}
          </div>

          {allowPlatformPicker && (
            <div className={`flex items-center justify-center ${isCover ? 'max-w-[180px] sm:max-w-[260px] mx-auto' : ''}`}>
              <button
                type="button"
                onClick={() => setIsPickerOpen(true)}
                disabled={isUploading}
                className="w-full py-1.5 sm:py-2 px-3 sm:px-4 rounded-lg bg-white text-black border border-slate-200 hover:bg-slate-50 hover:border-slate-300 text-[11px] sm:text-xs font-mono font-medium transition cursor-pointer shadow-xs text-center"
              >
                Choose from Library
              </button>
            </div>
          )}

          {isCover && (
            <p className="text-[10.5px] font-mono text-[var(--ink-muted)] text-center">
              Standard HatchPen ratio: 512 × 763 px. Non-standard covers will be fitted to this frame across Discover & Story pages.
            </p>
          )}
        </div>
      )}

      {uploadError && (
        <p className="text-[11px] font-mono text-rose-500 pt-1">{uploadError}</p>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files[0]) {
            handleFile(e.target.files[0])
          }
        }}
      />

      {/* Cloudinary Asset Picker Modal */}
      {allowPlatformPicker && (
        <CloudinaryAssetPickerModal
          isOpen={isPickerOpen}
          onClose={() => setIsPickerOpen(false)}
          onSelect={(url) => {
            revokeDeferredPreview()
            setImageLoadError(false)
            onImageUploaded(url)
          }}
          type={folder === 'banners' ? 'banner' : 'book_cover'}
          currentUrl={currentImageUrl}
        />
      )}
    </div>
  )
}
