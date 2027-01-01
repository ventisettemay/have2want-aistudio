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
    <header className={`flex flex-col gap-1.5 px-4 pt-3 pb-2 shrink-0 ${className}`}>
      <div className="flex items-center gap-2.5">
        <span className="text-[#00ff66] flex items-center justify-center shrink-0" aria-hidden="true">
          {icon}
        </span>
        <h2 className="text-sm sm:text-base font-black tracking-tight text-white truncate">
          {title}
        </h2>
      </div>
      <div className="w-full h-0.5 bg-gradient-to-r from-[#00ff66]/70 via-cyan-500/40 to-transparent rounded-full" />
    </header>
  );
}
