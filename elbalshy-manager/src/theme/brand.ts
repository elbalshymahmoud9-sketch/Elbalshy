import { I18nManager } from 'react-native';

export const brand = {
  storeName: 'Elbalshy',
  tagline: 'إدارة المحل',
  colors: {
    background: '#FFFFFF',
    primary: '#A45D6A',
    soft: '#F6E6E6',
    text: '#3B2A2D',
    muted: '#7D696D',
    error: '#B3261E',
  },
};

export const rtlRow = I18nManager.isRTL ? 'row' : 'row-reverse';
export const rtlAlign = I18nManager.isRTL ? 'left' : 'right';
