// frontend/src/components/app/LoadState.jsx
//
// What a page shows when its data can't be loaded, or when there is none yet.
// The two must never look alike: a failed request is not an empty account.

const TONES = {
  room: {
    title: "text-white", body: "text-[#e3dffb]",
    button: "border-white/40 text-white hover:bg-white/10",
  },
  paper: {
    title: "text-[#1b1938]", body: "text-[#55537a]",
    button: "border-[#1b1938]/35 text-[#1b1938] hover:bg-[#1b1938]/[0.07]",
  },
};

function State({ title, children, action, onAction, tone, role, className = "" }) {
  const t = TONES[tone];
  return (
    <div role={role} className={className}>
      <p className={`font-headline text-[24px] font-bold leading-tight tracking-[-0.02em] ${t.title}`}>{title}</p>
      {children && <p className={`mt-2 max-w-[52ch] text-[17px] leading-relaxed ${t.body}`}>{children}</p>}
      {action && (
        <button type="button" onClick={onAction}
          className={`mt-5 min-h-11 rounded-full border px-5 py-2.5 text-[16px] font-semibold transition-colors ${t.button}`}>
          {action}
        </button>
      )}
    </div>
  );
}

export function LoadError({ title, message, onRetry, tone = "room", className }) {
  return <State role="alert" title={title} action="Try again" onAction={onRetry} tone={tone} className={className}>{message}</State>;
}

export function EmptyState({ title, children, action, onAction, tone = "room", className }) {
  return <State title={title} action={action} onAction={onAction} tone={tone} className={className}>{children}</State>;
}
