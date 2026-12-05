/**
 * Book a home test: where to collect (the web's CollectionAddressStep, NewAddressForm, AddressPlaceSearch,
 * AddressDetailsFields and RemoveAddressSheet, same words). Saved addresses first; tapping one checks
 * at once that Redcliffe's collectors reach it (labAddressProblem, then GET /api/labs/serviceability) and
 * moves on if they do. A new address is found with the area search, so it is saved with its map location;
 * the form's state is the web's own hook (useNewAddressForm). "Use my current location" needs the device
 * location module, which this build does not carry, so the search is the way in.
 */

import { keepTogether } from "@m/lib/keepTogether";
import { useState } from "react";
import { View } from "react-native";
import { useNewAddressForm } from "@/features/lab-booking/useNewAddressForm";
import { errorMessage } from "@/lib/http/apiClient";
import { labAddressProblem } from "@/lib/validation/labBookingRules";
import { deleteAddress, listMyAddresses } from "@/services/addressService";
import { checkLabServiceability } from "@/services/labTestService";
import type { Address } from "@/types/address";
import { Button, Card, Field, Notice, Row, Sheet, Skeleton, Text, space, useLoad } from "@m/kit";

const NOT_SERVED = "Our partner lab does not collect at this address yet. Try another address.";

export function CollectionAddressStep({ chosenId, onChoose }: { chosenId: number | null; onChoose: (address: Address) => void }) {
  const addresses = useLoad(listMyAddresses);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Address | null>(null);
  const [checkingId, setCheckingId] = useState<number | null>(null);
  const [problem, setProblem] = useState<{ id: number; message: string } | null>(null);
  const [removedNote, setRemovedNote] = useState(false);

  const choose = async (address: Address) => {
    if (checkingId !== null) return;
    // Redcliffe books by map point and PIN: say what is missing before asking the lab
    const missing = labAddressProblem(address);
    if (missing || address.latitude === null || address.longitude === null) {
      setProblem({ id: address.id, message: missing ?? "This address has no map location." });
      return;
    }
    setCheckingId(address.id);
    setProblem(null);
    try {
      const result = await checkLabServiceability({ latitude: address.latitude, longitude: address.longitude });
      if (result.serviceable) onChoose(address);
      else setProblem({ id: address.id, message: NOT_SERVED });
    } catch (caught) {
      setProblem({ id: address.id, message: errorMessage(caught) });
    } finally {
      setCheckingId(null);
    }
  };

  /** After a save: the new address (already checked by the form) is used straight away. */
  const saved = async (newId: number | null) => {
    const list = await listMyAddresses();
    setAdding(false);
    const created = list.find((address) => address.id === newId) ?? [...list].sort((a, b) => b.id - a.id)[0];
    if (created) onChoose(created);
    else await addresses.reload();
  };

  if (addresses.loading) return <Skeleton height={180} />;
  if (addresses.error) return <Notice tone="error" title={addresses.error} action="Try again" onAction={addresses.reload} />;

  const list = addresses.data ?? [];
  if (adding || list.length === 0)
    return <NewAddressForm isFirst={list.length === 0} onSaved={saved} onCancel={list.length ? () => setAdding(false) : undefined} />;

  return (
    <View style={{ gap: space.md }}>
      <Text variant="body">The lab&apos;s collector comes to this address.</Text>
      {removedNote ? <Notice tone="ok" title="Address removed" /> : null}
      {list.map((address) => (
        <Card key={address.id} style={{ paddingVertical: space.xs, gap: 0 }}>
          <Row
            title={keepTogether(address.addressLine)}
            detail={[address.landmark, address.city, address.pincode, address.isPrimary ? "Primary" : ""].filter(Boolean).join(", ")}
            value={checkingId === address.id ? "Checking" : address.id === chosenId ? "Chosen" : undefined}
            last
            onPress={() => choose(address)}
          />
          {problem?.id === address.id ? <Notice tone="error" title={problem.message} /> : null}
          <View style={{ alignItems: "flex-end" }}>
            <Button kind="quiet" full={false} label="Remove" onPress={() => setRemoving(address)} accessibilityHint={`Removes ${address.addressLine}`} />
          </View>
        </Card>
      ))}
      <Button kind="ghost" label="Add an address" onPress={() => setAdding(true)} />
      <RemoveAddressSheet
        address={removing}
        onClose={() => setRemoving(null)}
        onRemoved={(address) => {
          setRemoving(null);
          if (problem?.id === address.id) setProblem(null);
          setRemovedNote(true);
        }}
      />
    </View>
  );
}

function NewAddressForm({ isFirst, onSaved, onCancel }: { isFirst: boolean; onSaved: (addressId: number | null) => Promise<void>; onCancel?: () => void }) {
  const form = useNewAddressForm(isFirst, onSaved, true);
  const [editingPin, setEditingPin] = useState(false);
  const [addingLandmark, setAddingLandmark] = useState(form.landmark !== "");

  if (!form.place)
    return (
      <View style={{ gap: space.md }}>
        <Field
          label="Search your area"
          value={form.query}
          onChangeText={form.changeQuery}
          placeholder="Society, building, street or PIN code"
          autoComplete="off"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={() => {
            if (form.matches?.[0]) void form.pick(form.matches[0]);
          }}
          autoFocus
        />
        {form.searching && !form.matches?.length ? <Text variant="small" accessibilityLiveRegion="polite">Searching…</Text> : null}
        {!form.searching && form.matches && form.matches.length === 0 ? (
          <Text variant="small" accessibilityLiveRegion="polite">Nothing found. Try the society, sector or PIN code.</Text>
        ) : null}
        {form.matches && form.matches.length > 0 ? (
          <Card style={{ paddingVertical: space.xs, gap: 0 }}>
            {form.matches.map((match, index) => (
              <Row
                key={match.eloc}
                title={match.name}
                detail={match.address}
                value={form.checkingEloc === match.eloc ? "Checking" : undefined}
                last={index === form.matches!.length - 1}
                onPress={() => void form.pick(match)}
              />
            ))}
          </Card>
        ) : null}
        {form.error ? <Notice tone="error" title={form.error} /> : null}
        {onCancel ? <Button kind="ghost" label="Use a saved address" onPress={onCancel} /> : null}
      </View>
    );

  const pinOpen = editingPin || !/^\d{6}$/.test(form.pincode);
  return (
    <View style={{ gap: space.md }}>
      <Card style={{ flexDirection: "row", alignItems: "center" }}>
        <Text variant="small" tone="ink" style={{ flex: 1 }}>{form.place.address}</Text>
        <Button kind="quiet" full={false} label="Change" onPress={form.changePlace} accessibilityHint="Search for the area again" />
      </Card>
      <Field label="House or flat, building and street" value={form.line} onChangeText={form.setLine} autoComplete="street-address" textContentType="streetAddressLine1" autoFocus />
      {addingLandmark ? (
        <Field label="Landmark (optional)" value={form.landmark} onChangeText={form.setLandmark} placeholder="For example, near the metro station" autoFocus />
      ) : (
        <Button kind="quiet" full={false} label="Add a landmark for the collector" onPress={() => setAddingLandmark(true)} />
      )}
      {pinOpen ? (
        <Field
          label="PIN code"
          value={form.pincode}
          onChangeText={(text) => form.setPincode(text.replace(/\D/g, "").slice(0, 6))}
          keyboardType="number-pad"
          maxLength={6}
          autoComplete="postal-code"
          textContentType="postalCode"
        />
      ) : (
        <Card style={{ flexDirection: "row", alignItems: "center" }}>
          <Text variant="small" tone="ink" style={{ flex: 1 }}>{`PIN code ${form.pincode}`}</Text>
          <Button kind="quiet" full={false} label="Edit" onPress={() => setEditingPin(true)} accessibilityHint="Edit the PIN code" />
        </Card>
      )}
      {form.error ? <Notice tone="error" title={form.error} /> : null}
      <Button
        label={form.saving ? "Saving" : form.complete ? "Save and continue" : "Add the address to continue"}
        busy={form.saving}
        disabled={!form.complete}
        onPress={() => void form.save()}
        testID="address-save"
      />
    </View>
  );
}

function RemoveAddressSheet({ address, onClose, onRemoved }: { address: Address | null; onClose: () => void; onRemoved: (address: Address) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    if (!address || busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteAddress(address.id);
      onRemoved(address);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={address !== null} onClose={onClose} title="Remove this address">
      <Text variant="body">{address ? keepTogether([address.addressLine, address.city, address.pincode].filter(Boolean).join(", ")) : ""}</Text>
      {error ? <Notice tone="error" title={error} /> : null}
      <Button kind="danger" label={busy ? "Removing" : "Remove address"} busy={busy} onPress={remove} />
      <Button kind="quiet" label="Keep it" onPress={onClose} />
    </Sheet>
  );
}
