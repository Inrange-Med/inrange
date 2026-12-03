/**
 * Book a home test: the day and time (the web's features/lab-booking/components/CollectionTimeStep.tsx).
 * Redcliffe's one-hour windows at the chosen address; patients book tomorrow or the day after.
 */

import { useCallback } from "react";
import { View } from "react-native";
import { toApiDate } from "@/lib/format/dateTime";
import { fastingSentence } from "@/lib/format/labPackage";
import { listLabSlots } from "@/services/labTestService";
import type { LabPackage } from "@/types/labTest";
import { Notice, space } from "@m/kit";
import { NO_CLOSED_DAYS, SlotPicker, type PickableSlot } from "@m/kit/SlotPicker";

export function CollectionTimeStep({ addressId, labPackage, onChoose }: { addressId: number; labPackage: LabPackage; onChoose: (slot: PickableSlot) => void }) {
  const loadSlots = useCallback(
    async (day: Date): Promise<PickableSlot[]> => (await listLabSlots(toApiDate(day), addressId)).map((slot) => ({ id: slot.id, at: slot.startsAt, open: slot.open })),
    [addressId],
  );
  const fasting = fastingSentence(labPackage.fastingNote);
  return (
    <View style={{ gap: space.md }}>
      {fasting ? <Notice title={fasting} /> : null}
      <SlotPicker
        loadSlots={loadSlots}
        onConfirm={async (slot) => onChoose(slot)}
        confirmLabel="Continue with"
        dayCount={2}
        firstDay={1}
        closedWeekdays={NO_CLOSED_DAYS}
        note="The collector comes within the hour you pick."
      />
    </View>
  );
}
