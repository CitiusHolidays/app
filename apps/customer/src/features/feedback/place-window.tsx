import type { DestinationPhoto } from '@citius/backend/customer';
import type { StyleProp, ViewStyle } from 'react-native';

import { DestinationCover } from '@/components/destination-cover';
import { viewHeight } from '@/components/journeys/shade';
import { TripWindow } from '@/components/journeys/trip-window';

/** The shade while feedback waits, and once it has arrived. */
const SHADE = { asked: 0.5, sent: 0.95 } as const;

/** The trip's own plane window: half down over a trip that is over, up again once its feedback is in. */
export function PlaceWindow({ photo, sent = false, style, unit }: { photo: DestinationPhoto | null; sent?: boolean; style?: StyleProp<ViewStyle>; unit: number }) {
  const up = sent ? SHADE.sent : SHADE.asked;
  return (
    <TripWindow size={unit > 3.5 ? 'large' : 'small'} style={style} unit={unit} up={up}>
      {photo ? <DestinationCover photo={photo} scrim="none" style={{ bottom: undefined, height: viewHeight(photo, up) * unit }} /> : null}
    </TripWindow>
  );
}
