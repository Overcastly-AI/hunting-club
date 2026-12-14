import {
  canAddProperty,
  EDIT_MENU,
  fixThisZoneNote,
  PROPERTY_PROBLEMS,
  propertyLabel,
  STAND_MOVE,
  zoneFindings,
} from '@huntclub/shared';
import { Pencil, Pentagon, Plus, TriangleAlert, Undo2 } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Alert, Button } from '../../../ui';
import type { PlanProperty, PlanZone } from '../../store';
import { editCopy } from '../copy';
import { HowText, LabelText, ProblemText, Tool, type Panel } from '../ShapeTools';
import { Menu, MenuRow } from './Menu';

type RestProps = {
  properties: readonly PlanProperty[];
  zones: readonly PlanZone[];
  message: string | null;
  /** The last stand moved, while Undo is offered (beside the message). */
  onUndo?: () => void;
  busy: boolean;
  /** This club's refused edits (RefusedEdits), above what the last change did. */
  refused: ReactNode;
  onMenu: () => void;
  onProperty: (id: string) => void;
  onAddProperty: () => void;
  onAddStand: () => void;
  onAddZone: () => void;
  onZone: (id: string) => void;
};

/**
 * At rest: the one Add menu (docs/DESIGN.md "Map chrome" 7, as the web's "+ Add"): its button in
 * the peek raises the sheet to the menu, Add stand, Add zone and Add property (until the club has
 * as many as it may); then the club's properties and zones, each opening in its editor; and what
 * the last change did.
 */
export function restPanel(props: RestProps): Panel {
  return {
    status: props.message ?? editCopy.restHow,
    actions: (
      <>
        {props.onUndo ? (
          <Tool
            icon={Undo2}
            label={STAND_MOVE.undo}
            onPress={props.onUndo}
            disabled={props.busy}
            words
          />
        ) : null}
        <Button
          variant="outline"
          icon={Plus}
          label={EDIT_MENU.open.label}
          spoken={EDIT_MENU.open.name}
          onPress={props.onMenu}
        />
      </>
    ),
    body: (
      <>
        {props.refused}
        {props.message ? (
          <Alert variant="success" live>
            {props.message}
          </Alert>
        ) : null}
        {addMenu(props)}
        {propertyRows(props)}
        {zoneRows(props)}
      </>
    ),
  };
}

/** Add stand, Add zone and Add property (until the club has as many as it may). */
function addMenu(props: RestProps): ReactNode {
  return (
    <>
      <Menu>
        <MenuRow icon={Plus} label={EDIT_MENU.addStand} onPress={props.onAddStand} />
        <MenuRow icon={Plus} label={EDIT_MENU.addZone} onPress={props.onAddZone} />
        {canAddProperty(props.properties.length) ? (
          <MenuRow icon={Pentagon} label={EDIT_MENU.addProperty} onPress={props.onAddProperty} />
        ) : null}
      </Menu>
      {canAddProperty(props.properties.length) ? null : (
        <HowText>{PROPERTY_PROBLEMS.tooMany()}</HowText>
      )}
    </>
  );
}

/** The club's properties, each opening in its editor. */
function propertyRows(props: RestProps): ReactNode {
  if (!props.properties.length) return null;
  return (
    <>
      <LabelText text={editCopy.properties} />
      {props.properties.map((property) => (
        <MenuRow
          key={property.id}
          icon={Pencil}
          label={propertyLabel(property)}
          spoken={EDIT_MENU.edit}
          onPress={() => props.onProperty(property.id)}
        />
      ))}
    </>
  );
}

/** The club's zones, each opening in its editor; a zone that breaks the zone rules is flagged. */
function zoneRows(props: RestProps): ReactNode {
  if (!props.zones.length) return null;
  const findings = zoneFindings(props.properties, props.zones);
  return (
    <>
      <LabelText text={editCopy.zones} />
      {props.zones.map((zone) => {
        // A zone saved before the zone rule that breaks it: kept, flagged for the admin.
        const found = findings.get(zone.id);
        return (
          <View key={zone.id}>
            <MenuRow
              icon={found ? TriangleAlert : Pencil}
              label={zone.name}
              spoken={EDIT_MENU.edit}
              onPress={() => props.onZone(zone.id)}
            />
            {found ? <ProblemText text={fixThisZoneNote(found)} /> : null}
          </View>
        );
      })}
    </>
  );
}
