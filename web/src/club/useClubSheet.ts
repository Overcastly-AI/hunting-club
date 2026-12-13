import { DESKTOP_MEDIA, SHORT_MEDIA, type SheetDetent } from '@huntclub/design';
import { useMediaQuery } from '@huntclub/ui/hooks/use-media-query';
import { useRef, useState } from 'react';
import { useElementSize } from '../components/useElementSize';
import { type SheetReveal } from '../map/useSheetDrag';

/**
 * Where My club's panel sits: beside the map on a desktop (`wide`), else a bottom sheet at its
 * detent; the club view's size, where the sheet's body scrolls to when it rises, and the slots an
 * editor puts its pill, draw bar and fields in.
 */
export function useClubSheet() {
  const wide = useMediaQuery(DESKTOP_MEDIA);
  const short = useMediaQuery(SHORT_MEDIA);
  const [detent, setDetent] = useState<SheetDetent>('peek');
  const sectionRef = useRef<HTMLElement>(null);
  const sectionSize = useElementSize(sectionRef, { width: 0, height: 0 });
  // Where the sheet's body scrolls to when it rises (MapSheet): Needs you, or an editor's top.
  const [reveal, setReveal] = useState<SheetReveal | null>(null);
  const revealed = (to: SheetReveal['to']) =>
    setReveal((r: SheetReveal | null) => ({ key: (r?.key ?? 0) + 1, to }));
  // Where an editor puts its pill, draw bar and fields (map/editSlots.tsx).
  const [pillSlot, setPillSlot] = useState<HTMLElement | null>(null);
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null);
  const [bodySlot, setBodySlot] = useState<HTMLElement | null>(null);
  return {
    wide,
    short,
    detent,
    setDetent,
    sectionRef,
    sectionSize,
    reveal,
    revealed,
    slots: { pill: pillSlot, bar: barSlot, body: bodySlot },
    setPillSlot,
    setBarSlot,
    setBodySlot,
  };
}

export type ClubSheet = ReturnType<typeof useClubSheet>;
