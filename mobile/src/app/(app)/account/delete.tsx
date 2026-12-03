import { router } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { ApiError, apiRequest, errorMessage } from "@/lib/http/apiClient";
import { clearSession } from "@/lib/session/authSession";
import { Button, Card, Field, Notice, Screen, Text, space } from "@m/kit";

const NOT_YET = "Account deletion is being switched on. Message your care team and we will delete it within 7 days.";

/**
 * Delete account (app only; Apple 5.1.1(v), Google Play and the DPDP Act): what goes, what the law makes
 * inrange keep and for how long, then the patient types DELETE. POST /api/patient/account/delete
 * { confirm: "DELETE" }; on success this phone signs out and lands on sign-in. Before the endpoint ships
 * (404) it says how the care team does it instead.
 */
export default function DeleteAccount() {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notYet, setNotYet] = useState(false);
  const ready = typed.trim().toUpperCase() === "DELETE";

  const remove = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await apiRequest("/api/patient/account/delete", { method: "POST", body: { confirm: "DELETE" } });
      clearSession();
      router.replace("/sign-in");
      Alert.alert("Your account is deleted", "You are signed out of inrange on this phone. What the law makes us keep is deleted when that period ends.");
    } catch (caught) {
      if (caught instanceof ApiError && caught.isMissingEndpoint) setNotYet(true);
      else setError(errorMessage(caught, "Your account was not deleted. Check your connection and try again."));
      setBusy(false);
    }
  };

  return (
    <Screen
      title="Delete your account"
      footer={
        notYet ? (
          <Button kind="ghost" label="Message your care team" onPress={() => router.push("/messages")} />
        ) : (
          <Button kind="danger" label={busy ? "Deleting" : "Delete my account"} busy={busy} disabled={!ready} onPress={remove} />
        )
      }
    >
      <Card>
        <Text variant="cardTitle" accessibilityRole="header">What is deleted</Text>
        <Text variant="body">
          Your inrange account: your profile, the answers and settings you gave us, your saved addresses and your sign-in. This cannot be undone.
        </Text>
      </Card>
      <Card>
        <Text variant="cardTitle" accessibilityRole="header">What the law makes us keep</Text>
        <Text variant="body">
          Your medical records (consultation notes, prescriptions and lab reports) and your payment invoices are kept for the period the law requires, then deleted. A record of activity on your account is kept for one year. None of it is used for anything else while it is kept.
        </Text>
      </Card>
      <Text variant="body">
        If a consultation, a home blood test or a medicine delivery is coming up, message your care team first so it can be cancelled or finished.
      </Text>

      {notYet ? (
        <Notice title={NOT_YET} />
      ) : (
        <View style={styles.confirm}>
          <Field
            label="Type DELETE to confirm"
            value={typed}
            onChangeText={(t) => {
              setTyped(t);
              setError(null);
            }}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            returnKeyType="done"
            onSubmitEditing={remove}
            error={error}
          />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  confirm: { marginTop: space.sm },
});
