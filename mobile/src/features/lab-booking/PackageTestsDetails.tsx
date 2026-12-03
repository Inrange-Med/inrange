/**
 * "What is tested": a Redcliffe package's tests, loaded the first time it opens (the web's
 * features/lab-booking/components/PackageTestsDetails.tsx). Each group is a row that opens to its list; a
 * group that is a single test is listed under "Also tested".
 */

import { useState } from "react";
import { View } from "react-native";
import { errorMessage } from "@/lib/http/apiClient";
import { getLabPackageTests } from "@/services/labTestService";
import type { LabPackageTests } from "@/types/labTest";
import { Button, Row, Text, space } from "@m/kit";

export function PackageTestsDetails({ code, testCount }: { code: string; testCount?: number }) {
  const [open, setOpen] = useState(false);
  const [tests, setTests] = useState<LabPackageTests | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const loadedCount = tests?.groups.reduce((sum, group) => sum + Math.max(1, group.tests.length), 0);
  const count = testCount || loadedCount;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (!next || tests) return;
    setMessage("Loading");
    getLabPackageTests(code)
      .then((loaded) => {
        setTests(loaded);
        setMessage(null);
      })
      .catch((caught) => setMessage(errorMessage(caught)));
  };

  const groups = tests?.groups.filter((group) => group.tests.length > 1) ?? [];
  const singles = tests?.groups.filter((group) => group.tests.length <= 1).map((group) => group.tests[0] ?? group.name) ?? [];

  return (
    <View style={{ gap: space.sm }}>
      <Button kind="ghost" label={`${open ? "Hide what is tested" : "What is tested"}${count ? ` (${count})` : ""}`} onPress={toggle} />
      {open && message ? <Text variant="small" accessibilityLiveRegion="polite">{message}</Text> : null}
      {open && tests ? (
        <View>
          {groups.map((group, index) => (
            <View key={group.name}>
              <Row
                title={group.name}
                value={String(group.tests.length)}
                last={index === groups.length - 1 && singles.length === 0 && openGroup !== group.name}
                onPress={() => setOpenGroup((now) => (now === group.name ? null : group.name))}
                accessibilityHint={openGroup === group.name ? "Hides the tests" : "Shows the tests"}
              />
              {openGroup === group.name ? (
                <View style={{ gap: 2, paddingVertical: space.sm }}>
                  {group.tests.map((name) => (
                    <Text key={name} variant="small">{name}</Text>
                  ))}
                </View>
              ) : null}
            </View>
          ))}
          {singles.length > 0 ? (
            <View style={{ gap: 2, paddingTop: space.sm }}>
              {groups.length > 0 ? <Text variant="label">Also tested</Text> : null}
              {singles.map((name) => (
                <Text key={name} variant="small">{name}</Text>
              ))}
            </View>
          ) : null}
          {groups.length === 0 && singles.length === 0 ? <Text variant="small">The lab has not listed the tests for this package.</Text> : null}
        </View>
      ) : null}
    </View>
  );
}
