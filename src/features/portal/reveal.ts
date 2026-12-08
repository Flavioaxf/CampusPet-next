import { useCallback, useRef } from 'react';

const reducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Animação discreta ao rolar: quando a seção entra na tela pela primeira vez, sobe 12 px e ganha
 * opacidade em 360 ms. O conteúdo nunca começa escondido: sem `IntersectionObserver`, sem a
 * Web Animations API ou com preferência por menos movimento, nada é animado e a seção já aparece
 * no estado final. Cada seção anima uma única vez.
 */
export function useReveal<T extends HTMLElement>() {
  const observer = useRef<IntersectionObserver | null>(null);
  return useCallback((node: T | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!node || typeof IntersectionObserver === 'undefined' || typeof node.animate !== 'function') return;
    if (reducedMotion()) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          io.disconnect();
          if (reducedMotion()) return;
          entry.target.animate(
            [
              { opacity: 0.55, transform: 'translateY(12px)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 360, easing: 'ease-out' },
          );
        }
      },
      { threshold: 0.12 },
    );
    io.observe(node);
    observer.current = io;
  }, []);
}
