import { useRef, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';

type BaseNavProps = {
  id: string;
  children: ReactNode;
  onClick?: () => void;
  prefersReducedMotion?: boolean;
};

export function NavItem({
  id,
  children,
  onClick,
  className = '',
  prefersReducedMotion = false,
}: BaseNavProps & { className?: string }) {
  const [isHovered, setIsHovered] = useState(false);
  const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transitionEase = prefersReducedMotion ? 'linear' : [0.22, 1, 0.36, 1];
  const transitionDuration = prefersReducedMotion ? 0.01 : 0.4;

  const clearHoverTimeout = () => {
    if (!hoverTimeoutRef.current) return;
    clearTimeout(hoverTimeoutRef.current);
    hoverTimeoutRef.current = null;
  };

  const handleMouseEnter = () => {
    clearHoverTimeout();
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    clearHoverTimeout();
    hoverTimeoutRef.current = setTimeout(() => {
      setIsHovered(false);
    }, 50);
  };

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    clearHoverTimeout();
    onClick?.();
  };

  return (
    <button
      type="button"
      className={`relative w-full cursor-pointer text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${className}`}
      style={className.includes('no-padding')
        ? { padding: 0, border: 'none', backgroundColor: 'transparent' }
        : { padding: '6px 10px 6px 10px', border: 'none', backgroundColor: 'transparent' }}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleMouseEnter}
      onBlur={handleMouseLeave}
      onClick={handleClick}
      aria-label={id.replace(/-/g, ' ')}
    >
      <motion.div
        className="absolute inset-0 rounded-squircle-md"
        style={{ backgroundColor: 'var(--panel-hover-bg)' }}
        initial={false}
        animate={{ opacity: isHovered ? 1 : 0 }}
        transition={{ duration: transitionDuration, ease: transitionEase }}
      />
      <motion.div
        className="relative z-10"
        initial={false}
        animate={{
          color: isHovered ? 'var(--color-text-strong)' : 'var(--color-text-soft)',
        }}
        transition={{ duration: transitionDuration, ease: transitionEase }}
      >
        {children}
      </motion.div>
    </button>
  );
}

export function SubItem({
  id,
  children,
  onClick,
  isActive,
  prefersReducedMotion = false,
}: BaseNavProps & { isActive?: boolean }) {
  const [isHovered, setIsHovered] = useState(false);
  const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transitionEase = prefersReducedMotion ? 'linear' : [0.22, 1, 0.36, 1];
  const transitionDuration = prefersReducedMotion ? 0.01 : 0.4;

  const clearHoverTimeout = () => {
    if (!hoverTimeoutRef.current) return;
    clearTimeout(hoverTimeoutRef.current);
    hoverTimeoutRef.current = null;
  };

  const handleMouseEnter = () => {
    clearHoverTimeout();
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    clearHoverTimeout();
    hoverTimeoutRef.current = setTimeout(() => {
      setIsHovered(false);
    }, 50);
  };

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    clearHoverTimeout();
    onClick?.();
  };

  return (
    <button
      type="button"
      className="relative w-full cursor-pointer px-[9px] py-[2px] text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleMouseEnter}
      onBlur={handleMouseLeave}
      onClick={handleClick}
      aria-pressed={!!isActive}
      style={{ border: 'none', backgroundColor: 'transparent' }}
      aria-label={id.replace(/-/g, ' ')}
    >
      {isActive && (
        <motion.div
          className="absolute inset-0 rounded-squircle-sm"
          style={{
            backgroundColor: 'var(--accent-soft-bg)',
            border: '1px solid var(--accent-soft-border)',
          }}
          initial={false}
          animate={{ opacity: 1 }}
          transition={{ duration: transitionDuration, ease: transitionEase }}
        />
      )}
      <motion.div
        className="absolute inset-0 rounded-squircle-sm"
        style={{ backgroundColor: 'var(--panel-hover-strong-bg)' }}
        initial={false}
        animate={{ opacity: isHovered && !isActive ? 1 : 0 }}
        transition={{ duration: transitionDuration, ease: transitionEase }}
      />
      <motion.div
        className="relative z-10 flex flex-col justify-center"
        initial={false}
        animate={{
          color: isActive
            ? 'var(--color-accent)'
            : isHovered
              ? 'var(--color-text-strong)'
              : 'var(--color-text-soft)',
          opacity: 1,
        }}
        style={{
          fontSize: 'calc(18.5px * var(--sidebar-ui-scale, 1))',
          letterSpacing: 'var(--sidebar-letter-spacing, normal)',
        }}
        transition={{ duration: transitionDuration, ease: transitionEase }}
      >
        <p style={{ lineHeight: 'calc(22px * var(--sidebar-ui-scale, 1))' }}>{children}</p>
      </motion.div>
    </button>
  );
}
