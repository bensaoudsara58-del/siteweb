import React from 'react';
import { BarChart3, Code2, Globe, Layers, Megaphone, Search, Share2, TrendingUp } from 'lucide-react';
import type { PackIconName } from '../../types/index.ts';

export const PACK_ICON_OPTIONS: Array<{ value: PackIconName; label: string }> = [
  { value: 'Share2', label: 'Réseaux sociaux' },
  { value: 'Globe', label: 'Web & E-commerce' },
  { value: 'Search', label: 'SEO / Recherche' },
  { value: 'TrendingUp', label: 'SEA / Croissance' },
  { value: 'Megaphone', label: 'Publicité' },
  { value: 'Code2', label: 'Développement' },
  { value: 'BarChart3', label: 'Analytics' },
  { value: 'Layers', label: 'Pack global' },
];

export const PackIcon: React.FC<{ name: PackIconName; className?: string }> = ({
  name,
  className = 'h-5 w-5',
}) => {
  switch (name) {
    case 'Share2':
      return <Share2 className={className} />;
    case 'Globe':
      return <Globe className={className} />;
    case 'Search':
      return <Search className={className} />;
    case 'TrendingUp':
      return <TrendingUp className={className} />;
    case 'Megaphone':
      return <Megaphone className={className} />;
    case 'Code2':
      return <Code2 className={className} />;
    case 'BarChart3':
      return <BarChart3 className={className} />;
    default:
      return <Layers className={className} />;
  }
};
