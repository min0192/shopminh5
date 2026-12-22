import React from 'react';
import { Gamepad2 } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const ShopLogo: React.FC<{ compact?: boolean; footer?: boolean }> = ({
  compact = false,
  footer = false,
}) => {
  const { settings } = useApp();
  const name = settings.logo_text || settings.shop_name || 'SHOPMINH5';

  if (compact) {
    return (
      <span
        className="w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-md shrink-0"
        style={{
          background: 'linear-gradient(135deg, var(--primary-color), var(--secondary-color))',
        }}
      >
        <Gamepad2 className="w-5 h-5" />
      </span>
    );
  }

  return (
    <div className="inline-flex items-center gap-2 select-none">
      <img
        src="/art/shopminh5-banner.png"
        alt={name}
        className={`${
          footer ? 'h-16 sm:h-20' : 'h-10 sm:h-12'
        } w-auto object-contain drop-shadow-md`}
      />
    </div>
  );
};
