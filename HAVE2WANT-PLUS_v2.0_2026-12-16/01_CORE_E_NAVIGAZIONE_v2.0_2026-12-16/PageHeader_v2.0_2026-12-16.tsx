import React from 'react';

interface PageHeaderProps {
  icon: React.ReactNode;
  title: string;
  className?: string;
}

/**
 * Header essenziale per tutte le pagine: solo icona + titolo, senza cornici o bottoni ridondanti.
 */
export default function PageHeader({ icon, title, className = '' }: PageHeaderProps) {
  return (
    <header className={`flex items-center gap-2.5 px-4 pt-3 pb-2 shrink-0 ${className}`}>
      <span className="text-[#00ff66] flex items-center justify-center shrink-0" aria-hidden="true">
        {icon}
      </span>
      <h2 className="text-sm sm:text-base font-black tracking-tight text-white truncate">
        {title}
      </h2>
    </header>
  );
}
