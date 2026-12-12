import { useEffect, useState } from 'react';
import { onEditIntent, peekEditIntent, takeEditIntent } from '../map/editIntent';

/** The club switcher's Create another club: the create form over the club already run here. */
export function useAnotherClub() {
  const [another, setAnother] = useState(false);
  useEffect(() => {
    const take = () => {
      if (peekEditIntent()?.kind !== 'newClub') return;
      takeEditIntent();
      setAnother(true);
    };
    take();
    return onEditIntent(take);
  }, []);
  return [another, setAnother] as const;
}
