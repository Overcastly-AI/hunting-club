// What the map says when there is nothing to draw yet.
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@huntclub/ui/components/empty';
import { MapPinOff } from 'lucide-react';
import { MAP_SLOTS } from './slots';
import { type MapEmpty } from './mapTypes';

export function MapEmptyPlate(props: MapEmpty) {
  const Icon = props.icon ?? MapPinOff;
  return (
    <Empty
      data-slot={MAP_SLOTS.empty}
      className="absolute top-1/2 left-1/2 w-[min(var(--container-fact),calc(100%-2rem))] flex-none -translate-1/2 bg-card p-4 shadow-lg"
    >
      <EmptyHeader>
        <EmptyMedia>
          <Icon aria-hidden />
        </EmptyMedia>
        <EmptyTitle role="heading" aria-level={3}>
          {props.title}
        </EmptyTitle>
        <EmptyDescription>{props.line}</EmptyDescription>
      </EmptyHeader>
      {props.action ? <EmptyContent>{props.action}</EmptyContent> : null}
    </Empty>
  );
}
