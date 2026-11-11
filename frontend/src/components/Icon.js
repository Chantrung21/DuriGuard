/** Material Symbols icon (font is loaded in index.html). Decorative by default. */
export default function Icon({ name, className = '', fill = false, size, label }) {
  return (
    <span
      className={`material-symbols-outlined leading-none select-none ${className}`}
      style={{ fontVariationSettings: `'FILL' ${fill ? 1 : 0}`, ...(size ? { fontSize: size } : null) }}
      aria-hidden={label ? undefined : 'true'}
      aria-label={label}
      role={label ? 'img' : undefined}
    >
      {name}
    </span>
  );
}
