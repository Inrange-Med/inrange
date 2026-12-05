import { usePrivateScreen } from "@m/lib/usePrivateScreen";
import { keepTogether } from "@m/lib/keepTogether";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useNewAddressForm } from "@/features/lab-booking/useNewAddressForm";
import { longDate, shortDate } from "@/lib/format/dateTime";
import { formatRupees } from "@/lib/format/money";
import { errorMessage } from "@/lib/http/apiClient";
import { listMyAddresses } from "@/services/addressService";
import { boughtElsewhere, loadCarePlan, updateCart } from "@/services/carePlanService";
import type { Address } from "@/types/address";
import type { CartLine, MedicineCart } from "@/types/carePlan";
import { Button, Card, Field, Notice, Row, Screen, Sheet, SheetBody, Skeleton, Spinner, Stepper, Text, color, space, useLoad, useOneTap } from "@m/kit";
import { Bill } from "@m/kit/Bill";
import { openCheckout } from "@m/features/payments/checkout";
import { openStoredFile } from "@m/lib/openFile";

const rupees = (paise: number) => formatRupees(paise / 100);

/** One prescribed item (web: CartLineRow): medicine and pack, price under the struck MRP, quantity 0 up to the prescription. */
function CartLineRow({ line, disabled, last, onQuantity }: { line: CartLine; disabled: boolean; last: boolean; onQuantity: (q: number) => void }) {
  const shown = Math.max(line.quantity, 1);
  return (
    <View style={[styles.line, !last && styles.lineRule, line.quantity === 0 && styles.out]}>
      <View style={styles.lineTop}>
        <View style={styles.flex}>
          <Text variant="bodyStrong">{`${line.brand} ${line.strength}`}</Text>
          <Text variant="small" tone="ink3">{`${line.molecule}, ${line.pack}`}</Text>
        </View>
        <View style={styles.price}>
          {line.mrpPaise > line.pricePaise ? (
            <Text variant="small" tone="ink3" style={styles.struck} accessibilityLabel={`MRP ${rupees(line.mrpPaise * shown)}`}>{rupees(line.mrpPaise * shown)}</Text>
          ) : null}
          <Text variant="bodyStrong">{rupees(line.pricePaise * shown)}</Text>
        </View>
      </View>
      {line.available ? (
        <View style={styles.lineQty}>
          <Text variant="small" tone="ink3" style={styles.flex}>{line.quantity === 0 ? "Taken out" : `${line.prescribed} prescribed`}</Text>
          <Stepper value={line.quantity} max={line.prescribed} label={`${line.brand} ${line.strength}, quantity`} disabled={disabled} onChange={onQuantity} />
        </View>
      ) : (
        <Text variant="small" tone="ink3">No longer stocked. Any licensed pharmacy can fill it.</Text>
      )}
    </View>
  );
}

/**
 * A new delivery address, in place (web: NewAddressForm with labReach off, through the same
 * useNewAddressForm hook): search the area, pick the place, then the house and street and PIN code.
 */
function NewAddress({ isFirst, onSaved, onCancel }: { isFirst: boolean; onSaved: (id: number | null) => Promise<void>; onCancel?: () => void }) {
  const form = useNewAddressForm(isFirst, onSaved, false);
  if (!form.place) {
    return (
      <View style={styles.group}>
        <Field label="Search your area" value={form.query} onChangeText={form.changeQuery} placeholder="Society, building, street or PIN code" autoCorrect={false} returnKeyType="search" />
        {form.searching && !form.matches?.length ? <Text variant="small" tone="ink3">Searching</Text> : null}
        {!form.searching && form.matches && form.matches.length === 0 ? <Text variant="small" tone="ink3">Nothing found. Try the society, sector or PIN code.</Text> : null}
        {form.matches && form.matches.length > 0 ? (
          <View>
            {form.matches.map((match, i) => (
              <Row key={match.eloc} title={match.name} detail={match.address} value={form.checkingEloc === match.eloc ? "Checking" : undefined} last={i === form.matches!.length - 1} onPress={() => form.pick(match)} />
            ))}
          </View>
        ) : null}
        {form.error ? <Notice tone="error" title={form.error} /> : null}
        {onCancel ? <Button kind="ghost" label="Use a saved address" onPress={onCancel} /> : null}
      </View>
    );
  }
  return (
    <View style={styles.group}>
      <Row title={form.place.address} value="Change" last onPress={form.changePlace} />
      <Field label="House or flat, building and street" value={form.line} onChangeText={form.setLine} autoComplete="street-address" textContentType="streetAddressLine1" />
      <Field label="Landmark (optional)" value={form.landmark} onChangeText={form.setLandmark} placeholder="For example, near the metro station" />
      <Field label="PIN code" value={form.pincode} onChangeText={(v) => form.setPincode(v.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={6} autoComplete="postal-code" textContentType="postalCode" />
      {form.error ? <Notice tone="error" title={form.error} /> : null}
      <Button label={form.saving ? "Saving" : form.complete ? "Save and continue" : "Add the address to continue"} busy={form.saving} disabled={!form.complete} onPress={form.save} />
    </View>
  );
}

/** Where the medicines go (web: DeliveryAddress): one line with Change, or the form when nothing is saved. */
function DeliveryAddress({ address, onChoose }: { address: MedicineCart["address"]; onChoose: (addressId: number) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState<Address[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  if (!address)
    return (
      <NewAddress
        isFirst
        onSaved={async (id) => {
          if (id) await onChoose(id);
        }}
      />
    );

  const show = () => {
    setOpen(true);
    setSaved(null);
    setLoadError(null);
    listMyAddresses().then(setSaved, (caught) => setLoadError(errorMessage(caught)));
  };
  const close = () => {
    setOpen(false);
    setAdding(false);
  };

  return (
    <>
      <Row title={keepTogether(address.name || address.line)} detail={address.name ? keepTogether(address.line) : undefined} value="Change" last onPress={show} />
      <Sheet open={open} onClose={close} title="Deliver to">
        <SheetBody>
          {adding ? (
            <NewAddress
              isFirst={false}
              onCancel={() => setAdding(false)}
              onSaved={async (id) => {
                if (id) await onChoose(id);
                close();
              }}
            />
          ) : (
            <View>
              {loadError ? <Notice tone="error" title={loadError} action="Try again" onAction={show} /> : null}
              {saved === null && !loadError ? <Spinner label="Loading your addresses" /> : null}
              {(saved ?? []).map((option) => (
                <Row
                  key={option.id}
                  title={keepTogether(option.addressLine)}
                  detail={[option.landmark, option.city, option.pincode].filter(Boolean).join(", ")}
                  value={String(option.id) === address.id ? "Chosen" : undefined}
                  onPress={() => {
                    close();
                    if (String(option.id) !== address.id) void onChoose(option.id);
                  }}
                />
              ))}
              <Row title="A new address" last onPress={() => setAdding(true)} />
            </View>
          )}
        </SheetBody>
      </Sheet>
    </>
  );
}

/**
 * Your medicines (web: patient-dashboard/care/cart CartView): the cart a signed prescription filled, ready
 * on arrival; the patient may lower a quantity or take a line out, never go past the prescription. Pay
 * opens checkout with pay=now. "I already have these" stops the reminders. Screenshots are blocked.
 */
export default function Cart() {
  usePrivateScreen();
  const plan = useLoad(loadCarePlan);
  const [edited, setEdited] = useState<MedicineCart | null>(null);
  const [saving, setSaving] = useState(false);
  const [changeError, setChangeError] = useState<string | null>(null);
  const [elsewhere, setElsewhere] = useState(false);
  const [elsewhereError, setElsewhereError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);

  const prescription = plan.data?.prescription ?? null;
  const cart = edited ?? plan.data?.cart.cart ?? null;

  const change = async (next: Parameters<typeof updateCart>[0]) => {
    setSaving(true);
    setChangeError(null);
    try {
      setEdited(await updateCart(next));
    } catch (caught) {
      setChangeError(errorMessage(caught, "That change was not saved."));
    } finally {
      setSaving(false);
    }
  };
  const haveThem = async () => {
    setElsewhereError(null);
    try {
      await boughtElsewhere();
      setElsewhere(true);
    } catch (caught) {
      setElsewhereError(errorMessage(caught));
    }
  };
  const openPrescription = async () => {
    if (!prescription?.pdf || opening) return;
    setOpening(true);
    setOpenError(null);
    try {
      await openStoredFile(prescription.pdf, `inrange-prescription-${prescription.signedAt.slice(0, 10)}`, "Your prescription");
    } catch (caught) {
      setOpenError(errorMessage(caught, "The file could not be opened."));
    } finally {
      setOpening(false);
    }
  };
  const refresh = async () => {
    setEdited(null);
    await plan.reload();
  };

  const bought = cart?.lines.filter((l) => l.quantity > 0) ?? [];
  const canPay = Boolean(cart && cart.address && (bought.length || cart.plan) && !saving);
  const payLabel = !cart ? "" : !bought.length && !cart.plan ? "Nothing in your cart" : !cart.address ? "Add an address to pay" : `Pay ${rupees(cart.totalPaise)}`;
  const payOnce = useOneTap((cartId: string | number) => openCheckout({ purpose: "MEDICINE_ORDER", referenceId: cartId, returnTo: "/", payNow: true }));
  const prescriptionButton = prescription?.pdf ? (
    <Button kind="ghost" label={opening ? "Opening" : "Prescription"} busy={opening} onPress={openPrescription} accessibilityHint="Opens the signed prescription PDF" />
  ) : null;

  return (
    <Screen
      title="Your medicines"
      subtitle={cart && prescription ? `${prescription.doctorName} prescribed these on ${shortDate(prescription.signedAt)}.` : undefined}
      onRefresh={refresh}
      footer={
        cart ? (
          <Button
            label={payLabel}
            disabled={!canPay}
            onPress={() => payOnce(cart.id)}
          />
        ) : undefined
      }
    >
      {plan.loading && !plan.data ? (
        <>
          <Skeleton height={220} />
          <Skeleton height={180} />
        </>
      ) : null}
      {plan.error ? <Notice tone="error" title="Your medicines did not load." body={plan.error} action="Try again" onAction={plan.reload} /> : null}
      {openError ? <Notice tone="error" title={openError} /> : null}

      {plan.data && !cart ? (
        <Card>
          <Text variant="cardTitle">Nothing to order right now</Text>
          <Text variant="body">When your doctor prescribes medicine our pharmacy stocks, it is added here for you, ready to pay.</Text>
          {prescriptionButton}
        </Card>
      ) : null}

      {cart ? (
        <>
          {changeError ? <Notice tone="error" title={changeError} /> : null}
          <Card>
            <Text variant="cardTitle" accessibilityRole="header">{cart.kind === "REFILL" ? "Your next supply" : "Prescribed for you"}</Text>
            <View>
              {cart.lines.map((line, i) => (
                <CartLineRow
                  key={line.medicineId}
                  line={line}
                  disabled={saving}
                  last={i === cart.lines.length - 1}
                  onQuantity={(quantity) => change({ lines: [{ medicineId: line.medicineId, quantity }] })}
                />
              ))}
            </View>
            {cart.validUntil ? <Text variant="small" tone="ink3">Valid until {longDate(cart.validUntil)}. You can buy less than prescribed, never more.</Text> : null}
            {prescriptionButton}
          </Card>

          <Card>
            <Text variant="cardTitle" accessibilityRole="header">Deliver to</Text>
            <DeliveryAddress address={cart.address} onChoose={(addressId) => change({ addressId })} />
          </Card>

          <Card>
            <Bill
              lines={[
                ...(cart.plan ? [{ key: "plan", label: cart.plan.name, amount: rupees(cart.plan.pricePaise) }] : []),
                ...(cart.discountPaise > 0
                  ? [
                      { key: "mrp", label: "Medicines at MRP", amount: rupees(cart.mrpTotalPaise) },
                      { key: "off", label: `Discount, ${cart.discountPercent}%`, amount: `- ${rupees(cart.discountPaise)}` },
                    ]
                  : cart.plan
                    ? [{ key: "medicines", label: "Medicines", amount: rupees(cart.mrpTotalPaise) }]
                    : []),
              ]}
              total={{ label: "To pay", amount: rupees(cart.totalPaise) }}
            />
            <Text variant="small" tone="ink3">From inrange&apos;s licensed pharmacy. Card or UPI through Razorpay. You may also fill this prescription at any licensed pharmacy.</Text>
            {cart.boughtElsewhere || elsewhere ? (
              <Text variant="small" tone="ink3">You told us you have these, so we will not remind you.</Text>
            ) : (
              <Button kind="quiet" label="I already have these" onPress={haveThem} accessibilityHint="Stops the reminders about this order" />
            )}
            {elsewhereError ? <Notice tone="error" title={elsewhereError} /> : null}
            {saving ? <Spinner label="Saving your change" /> : null}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.md },
  flex: { flex: 1 },
  line: { paddingVertical: space.md, gap: space.sm },
  lineRule: { borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomColor: color.hairCard },
  out: { opacity: 0.55 },
  lineTop: { flexDirection: "row", gap: space.md },
  price: { alignItems: "flex-end" },
  struck: { textDecorationLine: "line-through" },
  lineQty: { flexDirection: "row", alignItems: "center", gap: space.md },
});
