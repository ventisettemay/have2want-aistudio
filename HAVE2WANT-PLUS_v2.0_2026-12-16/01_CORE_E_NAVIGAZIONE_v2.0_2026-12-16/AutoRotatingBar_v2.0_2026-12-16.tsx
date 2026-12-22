import { type VerticalGlobeLevel } from '@/lib/invertedTNavigation';

export interface AutoRotatingBarProps {
  horizontalIndex: number;
  verticalLevel: VerticalGlobeLevel;
  selectedCountry?: { flag?: string; code?: string; name?: string } | null;
  onGoHome: () => void;
  onSelectHorizontal: (index: number) => void;
  onSelectVertical: (level: VerticalGlobeLevel) => void;
  onOpenCountrySelector: () => void;
  onOpenCreate: () => void;
  revealSignal?: number;
}

// Disattivata su richiesta (Opzione A): navigazione orizzontale pulita con swipe/frecce, header e binario verticale dedicati.
export default function AutoRotatingBar(_props: AutoRotatingBarProps) {
  return null;
}
