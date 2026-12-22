export function TelegramLogo({ size = 20 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className="shrink-0">
      <circle cx="12" cy="12" r="12" fill="#229ED9" />
      <path fill="white" d="M5 11.6 17.7 6.4c.8-.3 1.2.1 1 1.1l-1.9 9.9c-.2 1-.7 1.2-1.5.7l-4.6-3.2c-.6-.4-.5-.8 0-1.3l5-4.6c.3-.3.1-.5-.3-.3l-6.6 4.2c-.5.3-1 .4-1.6.2L5 12.4c-.6-.2-.6-.6 0-.8Z" />
    </svg>
  );
}
