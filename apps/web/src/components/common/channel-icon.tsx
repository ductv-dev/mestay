import type { ChannelIconKey, ChannelRef } from '@mestay/shared';
import { Handshake, House, Phone, Tag } from 'lucide-react';
import {
  siAirbnb, siBookingdotcom, siExpedia, siFacebook, siGoogle, siInstagram, siTiktok, siTripdotcom, siZalo,
} from 'simple-icons';
import { cn } from '@/lib/utils';

const brands = {
  airbnb: siAirbnb,
  booking: siBookingdotcom,
  expedia: siExpedia,
  facebook: siFacebook,
  google: siGoogle,
  instagram: siInstagram,
  tiktok: siTiktok,
  tripcom: siTripdotcom,
  zalo: siZalo,
};

const symbols = { direct: House, phone: Phone, agent: Handshake, other: Tag };

type IconProps = {
  channel: Pick<ChannelRef, 'iconKey' | 'color'>;
  size?: number;
  mono?: boolean;
  className?: string;
};

/** Logo màu trên nền sáng, đơn sắc trên thanh lịch đã tô màu theo cấu hình kênh. */
export function ChannelIcon({ channel, size = 18, mono, className }: IconProps) {
  const key = channel.iconKey;
  const common = { 'aria-hidden': true, className: cn('shrink-0', className), width: size, height: size } as const;
  const ink = mono ? 'currentColor' : undefined;

  if (key === 'agoda') {
    return (
      <svg {...common} viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="12" fill={ink ?? '#E31837'} />
        <path fill={mono ? channel.color : 'white'} fillRule="evenodd" d="M15 7h2.5v10H15v-1.1a5.2 5.2 0 1 1 0-7.8ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0"/>
      </svg>
    );
  }
  if (key === 'traveloka') {
    return (
      <svg {...common} viewBox="0 0 24 24" fill={ink ?? '#0194F3'}>
        <path d="M1 6.5 13 11 9 2l8 8 2-1 5 1-5 1.5-3 4L8 22l3-7Z" />
        <path d="m1 6.5 12 4.5 3 4.5-5-.5Z" fill={mono ? channel.color : '#004E8E'} opacity=".55" />
      </svg>
    );
  }
  if (isBrand(key)) {
    const icon = brands[key];
    return (
      <svg {...common} viewBox="0 0 24 24" fill={ink ?? '#' + icon.hex}>
        <path d={icon.path} />
      </svg>
    );
  }
  const Symbol = symbols[key] ?? Tag;
  return <Symbol {...common} color={ink ?? channel.color} />;
}

function isBrand(key: ChannelIconKey): key is keyof typeof brands {
  return Object.hasOwn(brands, key);
}
