import { useLayoutEffect, type RefObject } from 'react'

const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export const scrollBehavior = (): ScrollBehavior => (calm() ? 'auto' : 'smooth')

/**
 * Плавный уход: React убирает узел сразу, поэтому вместо него доигрывает неживая копия.
 * Копия не ловит касаний и не видна экранному диктору.
 */
const leave = (el: HTMLElement, kind: 'sheet' | 'fade' | 'screen') => {
  const { left, top, width, height } = el.getBoundingClientRect()
  const ghost = el.cloneNode(true) as HTMLElement
  ghost.inert = true
  ghost.setAttribute('aria-hidden', 'true')
  ghost.removeAttribute('role')
  ghost.removeAttribute('aria-labelledby')
  Object.assign(ghost.style, {
    position: 'fixed', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`,
    right: 'auto', bottom: 'auto', margin: '0', maxWidth: 'none', maxHeight: 'none', zIndex: '55', pointerEvents: 'none', animation: 'none',
  })
  const parts: HTMLElement[] = [ghost]
  if (kind === 'sheet') {
    const shade = document.createElement('div')
    shade.className = 'sheet-shade'
    shade.setAttribute('aria-hidden', 'true')
    parts.unshift(shade)
  }
  document.body.append(...parts)
  // Прокрутка в копию не переносится, а без неё список и барабаны прыгнут к началу.
  ghost.scrollTop = el.scrollTop
  const from = el.querySelectorAll('.wheel')
  ghost.querySelectorAll('.wheel').forEach((w, i) => { w.scrollTop = from[i].scrollTop })

  const frames: Keyframe[] = kind === 'fade' ? [{ opacity: 1 }, { opacity: 0 }]
    : kind === 'screen' ? [{ transform: 'none', opacity: 1 }, { transform: 'translateY(48px) scale(0.96)', opacity: 0 }]
    : [{ transform: 'none' }, { transform: `translateY(${innerHeight - top + 20}px)` }]
  for (const part of parts) {
    const play = part.animate(part === ghost ? frames : [{ opacity: 1 }, { opacity: 0 }], { duration: kind === 'fade' ? 200 : 320, easing: EASE, fill: 'forwards' })
    play.onfinish = play.oncancel = () => part.remove()
  }
}

/** Вешает плавный уход на окно или экран. Возвращать ничего не нужно: сработает при размонтировании. */
export const useLeave = (ref: RefObject<HTMLElement | null>, kind: 'sheet' | 'fade' | 'screen') => {
  useLayoutEffect(() => {
    const el = ref.current
    return () => {
      if (el && !calm()) leave(el, kind)
    }
  }, [ref, kind])
}
