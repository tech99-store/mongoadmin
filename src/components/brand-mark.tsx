/** App mark: a simple original leaf (not MongoDB's trademarked logo), drawn in the current colour. */
export function LeafMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={className}>
      <path d="M12 2.5C8.2 6.3 7 9.8 7 13c0 3.4 2.2 6 5 7.3 2.8-1.3 5-3.9 5-7.3 0-3.2-1.2-6.7-5-10.5Z" fill="currentColor" />
      <path d="M12 5.5v16" stroke="var(--panel)" strokeOpacity=".55" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}
